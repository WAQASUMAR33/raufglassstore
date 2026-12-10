import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { createLedgerEntry, ACCOUNT_NATURE } from '@/lib/ledger-helper';
import { getNextId } from '@/lib/id-helper';
import { initBranchScope, resolveUpdatedByUserId } from '@/lib/branch-server';
import { rejectIfDayClosed } from '@/lib/day-end-guard';
import { resolveEffectiveCashAccountIdForRequest } from '@/lib/user-cash-account-server';

const EXPENSE_TX_OPTIONS = { timeout: 60000, maxWait: 60000 };

function buildExpenseLedgerRow({
  account,
  amount,
  billNo,
  trnxType,
  details,
  updatedBy,
  lId,
  cashPayment = 0,
  bankPayment = 0,
}) {
  const openBal = parseFloat(account.cus_balance || 0);
  const closingBal = Number((openBal - amount).toFixed(2));
  const ledgerEntryData = createLedgerEntry({
    cus_id: account.cus_id,
    opening_balance: openBal,
    debit_amount: amount,
    credit_amount: 0,
    closing_balance: closingBal,
    bill_no: billNo,
    trnx_type: trnxType || 'DEBIT',
    ledger_type: 'Expense',
    details,
    payments: amount,
    cash_payment: cashPayment,
    bank_payment: bankPayment,
    updated_by: updatedBy,
    account_nature: ACCOUNT_NATURE.PAYABLE,
  });

  account.cus_balance = closingBal;

  return {
    l_id: lId,
    ...ledgerEntryData,
    closingBalance: closingBal,
  };
}

async function writeExpenseLedgerEntry(tx, params) {
  const row = buildExpenseLedgerRow(params);
  const { closingBalance, ...ledgerData } = row;
  await tx.ledger.create({ data: ledgerData });
  await tx.customer.update({
    where: { cus_id: params.account.cus_id },
    data: { cus_balance: closingBalance },
  });
  return closingBalance;
}

async function writeExpenseLedgerEntries(tx, entries) {
  if (!entries.length) return;

  if (entries.length === 1) {
    await writeExpenseLedgerEntry(tx, entries[0]);
    return;
  }

  const rows = entries.map((entry) => buildExpenseLedgerRow(entry));
  await tx.ledger.createMany({
    data: rows.map(({ closingBalance, ...ledgerData }) => ledgerData),
  });

  const balanceByAccount = new Map();
  for (const row of rows) {
    balanceByAccount.set(row.cus_id, row.closingBalance);
  }

  await Promise.all(
    [...balanceByAccount.entries()].map(([cus_id, cus_balance]) =>
      tx.customer.update({ where: { cus_id }, data: { cus_balance } })
    )
  );
}

// GET - Fetch all expenses with related data
export async function GET(request) {
  const __branchScope = await initBranchScope(request);
  if (__branchScope.error) return __branchScope.error;

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id') ? parseInt(searchParams.get('id')) : null;

    if (id) {
      // Fetch single expense
      const expense = await prisma.expense.findUnique({
        where: { exp_id: id },
        include: {
          expense_title: true,
          sub_title: true,
          paid_from_account: {
            select: {
              cus_id: true,
              cus_name: true
            }
          },
          bank_account: {
            select: {
              cus_id: true,
              cus_name: true
            }
          },
          updated_by_user: {
            select: {
              full_name: true,
              role: true
            }
          }
        }
      });

      if (!expense) {
        return NextResponse.json({ error: 'Expense not found' }, { status: 404 });
      }

      return NextResponse.json(expense);
    } else {
      // Fetch all expenses
      const expenses = await prisma.expense.findMany({
        include: {
          expense_title: true,
          sub_title: true,
          paid_from_account: {
            select: {
              cus_id: true,
              cus_name: true
            }
          },
          bank_account: {
            select: {
              cus_id: true,
              cus_name: true
            }
          },
          updated_by_user: {
            select: {
              full_name: true,
              role: true
            }
          }
        },
        orderBy: {
          created_at: 'desc'
        }
      });

      return NextResponse.json(expenses);
    }
  } catch (error) {
    console.error('Error fetching expenses:', error);
    return NextResponse.json({ error: 'Failed to fetch expenses' }, { status: 500 });
  }
}

// POST - Create new expense (always paid immediately with ledger creation)
export async function POST(request) {
  const __branchScope = await initBranchScope(request);
  if (__branchScope.error) return __branchScope.error;
  const dayClosed = await rejectIfDayClosed();
  if (dayClosed) return dayClosed;

  try {
    const body = await request.json();
    const {
      exp_title,
      exp_type,
      sub_title_id,
      exp_detail,
      exp_amount,
      paymentMethod, // 'CASH', 'BANK', or 'PARTIAL'
      paid_from_account_id, // Cash Account ID (required for CASH / PARTIAL)
      bank_account_id, // Bank Account ID (required for BANK / PARTIAL)
      cash_amount, // Cash Amount (required for PARTIAL)
      bank_amount, // Bank Amount (required for PARTIAL)
      payment_reference,
      updated_by
    } = body;

    // Validate required fields
    if (!exp_title || !exp_type || !exp_amount || !paymentMethod) {
      return NextResponse.json({ error: 'Title, type, amount, and payment method are required' }, { status: 400 });
    }

    const expenseAmount = parseFloat(exp_amount);
    if (expenseAmount <= 0) {
      return NextResponse.json({ error: 'Amount must be greater than zero' }, { status: 400 });
    }

    // Resolve effective cash account (Admin → selected cash account; non-admin linked user → their linked account)
    const effectiveCashAccountId =
      paymentMethod === 'CASH' || paymentMethod === 'PARTIAL'
        ? await resolveEffectiveCashAccountIdForRequest(prisma, {
            request,
            userId: updated_by,
            requestedAccountId: paid_from_account_id,
          })
        : null;

    // Validate based on payment method
    let cashAmt = 0;
    let bankAmt = 0;

    if (paymentMethod === 'CASH') {
      if (!effectiveCashAccountId) {
        return NextResponse.json({ error: 'Cash account is required for cash payments' }, { status: 400 });
      }
      cashAmt = expenseAmount;
    } else if (paymentMethod === 'BANK') {
      if (!bank_account_id) {
        return NextResponse.json({ error: 'Bank account is required for bank payments' }, { status: 400 });
      }
      bankAmt = expenseAmount;
    } else if (paymentMethod === 'PARTIAL') {
      if (!effectiveCashAccountId || !bank_account_id) {
        return NextResponse.json({ error: 'Both cash and bank accounts are required for partial payments' }, { status: 400 });
      }
      cashAmt = parseFloat(cash_amount || 0);
      bankAmt = parseFloat(bank_amount || 0);

      if (cashAmt <= 0 || bankAmt <= 0) {
        return NextResponse.json({ error: 'Cash and bank amounts must be greater than zero for partial payments' }, { status: 400 });
      }

      if (Math.abs(cashAmt + bankAmt - expenseAmount) > 0.01) {
        return NextResponse.json({ error: 'Sum of cash and bank amounts must equal total expense amount' }, { status: 400 });
      }
    } else {
      return NextResponse.json({ error: 'Invalid payment method' }, { status: 400 });
    }

    // Check if expense title exists
    const expenseTitle = await prisma.expenseTitle.findUnique({
      where: { id: parseInt(exp_type) }
    });

    if (!expenseTitle) {
      return NextResponse.json({ error: 'Invalid expense type' }, { status: 400 });
    }

    const validatedUpdatedBy = await resolveUpdatedByUserId(request, updated_by, prisma);

    const paymentDetailsPrefix = `Payment for ${expenseTitle.title}: ${exp_title.trim()}`;
    const refSuffix = payment_reference ? ` - Ref: ${payment_reference}` : '';

    const result = await prisma.$transaction(async (tx) => {
      const accountFetches = [];
      if (cashAmt > 0) {
        accountFetches.push(
          tx.customer.findUnique({ where: { cus_id: effectiveCashAccountId } })
        );
      }
      if (bankAmt > 0) {
        accountFetches.push(
          tx.customer.findUnique({ where: { cus_id: parseInt(bank_account_id) } })
        );
      }

      const [exp_id, fetchedAccounts] = await Promise.all([
        body.exp_id ? Promise.resolve(body.exp_id) : getNextId('expense', 'exp_id', tx),
        accountFetches.length ? Promise.all(accountFetches) : Promise.resolve([]),
      ]);

      let cashAccount = null;
      let bankAccount = null;
      let accountIdx = 0;
      if (cashAmt > 0) {
        cashAccount = fetchedAccounts[accountIdx++];
        if (!cashAccount) throw new Error('Cash account not found');
      }
      if (bankAmt > 0) {
        bankAccount = fetchedAccounts[accountIdx++];
        if (!bankAccount) throw new Error('Bank account not found');
      }

      const expense = await tx.expense.create({
        data: {
          exp_id,
          exp_title: exp_title.trim(),
          exp_type: parseInt(exp_type),
          sub_title_id: sub_title_id ? parseInt(sub_title_id, 10) : null,
          exp_detail: exp_detail?.trim() || null,
          exp_amount: expenseAmount,
          is_paid: true,
          paid_from_account_id: cashAmt > 0 ? effectiveCashAccountId : null,
          cash_amount: cashAmt,
          bank_account_id: bankAmt > 0 ? parseInt(bank_account_id) : null,
          bank_amount: bankAmt,
          payment_date: new Date(),
          payment_reference: payment_reference || null,
          updated_by: validatedUpdatedBy,
        },
        include: {
          sub_title: true,
        },
      });

      const billNo = `EXP-${expense.exp_id}`;
      const ledgerWriteCount = (cashAmt > 0 ? 1 : 0) + (bankAmt > 0 ? 1 : 0);
      const nextLedgerId =
        ledgerWriteCount > 0 ? await getNextId('ledger', 'l_id', tx) : null;
      const ledgerEntries = [];

      if (cashAmt > 0 && cashAccount) {
        ledgerEntries.push({
          account: cashAccount,
          amount: cashAmt,
          billNo,
          trnxType: 'CASH_PAYMENT',
          details: `${paymentDetailsPrefix}${paymentMethod === 'PARTIAL' ? ' (Partial cash payment)' : ''}${refSuffix}`,
          updatedBy: validatedUpdatedBy,
          lId: nextLedgerId,
          cashPayment: cashAmt,
          bankPayment: 0,
        });
      }

      if (bankAmt > 0 && bankAccount) {
        const activeBank =
          cashAccount && cashAccount.cus_id === bankAccount.cus_id ? cashAccount : bankAccount;
        ledgerEntries.push({
          account: activeBank,
          amount: bankAmt,
          billNo,
          trnxType: 'BANK_PAYMENT',
          details: `${paymentDetailsPrefix}${paymentMethod === 'PARTIAL' ? ' (Partial bank payment)' : ''}${refSuffix}`,
          updatedBy: validatedUpdatedBy,
          lId: nextLedgerId + (cashAmt > 0 ? 1 : 0),
          cashPayment: 0,
          bankPayment: bankAmt,
        });
      }

      await writeExpenseLedgerEntries(tx, ledgerEntries);

      return {
        ...expense,
        expense_title: expenseTitle,
        paid_from_account: cashAccount
          ? { cus_id: cashAccount.cus_id, cus_name: cashAccount.cus_name }
          : null,
        bank_account: bankAccount
          ? { cus_id: bankAccount.cus_id, cus_name: bankAccount.cus_name }
          : null,
      };
    }, EXPENSE_TX_OPTIONS);

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    console.error('Error creating expense:', error);
    return NextResponse.json(
      { error: `Failed to create expense: ${error.message}` },
      { status: 500 }
    );
  }
}

// PUT - Update expense (handles ledger adjustments if payment details change)
export async function PUT(request) {
  const __branchScope = await initBranchScope(request);
  if (__branchScope.error) return __branchScope.error;
  const dayClosed = await rejectIfDayClosed();
  if (dayClosed) return dayClosed;

  try {
    const body = await request.json();
    const {
      id,
      exp_title,
      exp_type,
      sub_title_id,
      exp_detail,
      exp_amount,
      paymentMethod,
      paid_from_account_id,
      bank_account_id,
      cash_amount,
      bank_amount,
      payment_reference,
      updated_by
    } = body;

    if (!id) {
      return NextResponse.json({ error: 'Expense ID is required' }, { status: 400 });
    }

    if (!exp_title || !exp_type || !exp_amount || !paymentMethod) {
      return NextResponse.json({ error: 'Title, type, amount, and payment method are required' }, { status: 400 });
    }

    const expenseAmount = parseFloat(exp_amount);
    if (expenseAmount <= 0) {
      return NextResponse.json({ error: 'Amount must be greater than zero' }, { status: 400 });
    }

    // Resolve effective cash account for PUT (Admin → selected cash account; non-admin linked user → their linked account)
    const effectiveCashAccountIdPut =
      paymentMethod === 'CASH' || paymentMethod === 'PARTIAL'
        ? await resolveEffectiveCashAccountIdForRequest(prisma, {
            request,
            userId: updated_by,
            requestedAccountId: paid_from_account_id,
          })
        : null;

    // Validate based on payment method
    let cashAmt = 0;
    let bankAmt = 0;

    if (paymentMethod === 'CASH') {
      if (!effectiveCashAccountIdPut) {
        return NextResponse.json({ error: 'Cash account is required for cash payments' }, { status: 400 });
      }
      cashAmt = expenseAmount;
    } else if (paymentMethod === 'BANK') {
      if (!bank_account_id) {
        return NextResponse.json({ error: 'Bank account is required for bank payments' }, { status: 400 });
      }
      bankAmt = expenseAmount;
    } else if (paymentMethod === 'PARTIAL') {
      if (!effectiveCashAccountIdPut || !bank_account_id) {
        return NextResponse.json({ error: 'Both cash and bank accounts are required for partial payments' }, { status: 400 });
      }
      cashAmt = parseFloat(cash_amount || 0);
      bankAmt = parseFloat(bank_amount || 0);

      if (cashAmt <= 0 || bankAmt <= 0) {
        return NextResponse.json({ error: 'Cash and bank amounts must be greater than zero for partial payments' }, { status: 400 });
      }

      if (Math.abs(cashAmt + bankAmt - expenseAmount) > 0.01) {
        return NextResponse.json({ error: 'Sum of cash and bank amounts must equal total expense amount' }, { status: 400 });
      }
    } else {
      return NextResponse.json({ error: 'Invalid payment method' }, { status: 400 });
    }

    // Check if expense exists
    const existingExpense = await prisma.expense.findUnique({
      where: { exp_id: id }
    });

    if (!existingExpense) {
      return NextResponse.json({ error: 'Expense not found' }, { status: 404 });
    }

    // Check if expense title exists
    const expenseTitle = await prisma.expenseTitle.findUnique({
      where: { id: parseInt(exp_type) }
    });

    if (!expenseTitle) {
      return NextResponse.json({ error: 'Invalid expense type' }, { status: 400 });
    }

    const validatedUpdatedBy = await resolveUpdatedByUserId(request, updated_by, prisma);

    const result = await prisma.$transaction(async (tx) => {
      // 1. Revert old account balances
      if (existingExpense.paid_from_account_id && parseFloat(existingExpense.cash_amount || 0) > 0) {
        const cashAcc = await tx.customer.findUnique({
          where: { cus_id: existingExpense.paid_from_account_id }
        });
        if (cashAcc) {
          await tx.customer.update({
            where: { cus_id: existingExpense.paid_from_account_id },
            data: { cus_balance: parseFloat(cashAcc.cus_balance || 0) + parseFloat(existingExpense.cash_amount) }
          });
        }
      }

      if (existingExpense.bank_account_id && parseFloat(existingExpense.bank_amount || 0) > 0) {
        const bankAcc = await tx.customer.findUnique({
          where: { cus_id: existingExpense.bank_account_id }
        });
        if (bankAcc) {
          await tx.customer.update({
            where: { cus_id: existingExpense.bank_account_id },
            data: { cus_balance: parseFloat(bankAcc.cus_balance || 0) + parseFloat(existingExpense.bank_amount) }
          });
        }
      }

      // 2. Delete old ledger entries for this expense
      await tx.ledger.deleteMany({
        where: { bill_no: `EXP-${id}` }
      });

      // 3. Update expense record
      const updatedExpense = await tx.expense.update({
        where: { exp_id: id },
        data: {
          exp_title: exp_title.trim(),
          exp_type: parseInt(exp_type),
          sub_title_id: sub_title_id !== undefined ? (sub_title_id ? parseInt(sub_title_id, 10) : null) : undefined,
          exp_detail: exp_detail?.trim() || null,
          exp_amount: expenseAmount,
          is_paid: true,
          paid_from_account_id: cashAmt > 0 ? effectiveCashAccountIdPut : null,
          cash_amount: cashAmt,
          bank_account_id: bankAmt > 0 ? parseInt(bank_account_id) : null,
          bank_amount: bankAmt,
          payment_date: new Date(),
          payment_reference: payment_reference || null,
          updated_by: validatedUpdatedBy
        },
        include: {
          expense_title: true,
          sub_title: true,
          updated_by_user: {
            select: {
              full_name: true,
              role: true
            }
          }
        }
      });

      // Fetch accounts to apply new balance adjustments (with updated balance post-reversal)
      let cashAccount = null;
      let bankAccount = null;

      if (cashAmt > 0) {
        cashAccount = await tx.customer.findUnique({
          where: { cus_id: effectiveCashAccountIdPut }
        });
        if (!cashAccount) throw new Error('Cash account not found');
      }

      if (bankAmt > 0) {
        bankAccount = await tx.customer.findUnique({
          where: { cus_id: parseInt(bank_account_id) }
        });
        if (!bankAccount) throw new Error('Bank account not found');
      }

      const billNo = `EXP-${id}`;
      const ledgerWriteCount = (cashAmt > 0 ? 1 : 0) + (bankAmt > 0 ? 1 : 0);
      let nextLedgerId = ledgerWriteCount > 0 ? await getNextId('ledger', 'l_id', tx) : null;

      if (cashAmt > 0 && cashAccount) {
        await writeExpenseLedgerEntry(tx, {
          account: cashAccount,
          amount: cashAmt,
          billNo,
          trnxType: 'CASH_PAYMENT',
          details: `Payment for ${updatedExpense.expense_title?.title || 'Expense'}: ${updatedExpense.exp_title}${paymentMethod === 'PARTIAL' ? ' (Partial cash payment)' : ''}${payment_reference ? ` - Ref: ${payment_reference}` : ''}`,
          updatedBy: validatedUpdatedBy,
          lId: nextLedgerId,
          cashPayment: cashAmt,
          bankPayment: 0,
        });
        nextLedgerId += 1;
      }

      if (bankAmt > 0 && bankAccount) {
        const activeBank =
          cashAccount && cashAccount.cus_id === bankAccount.cus_id
            ? await tx.customer.findUnique({ where: { cus_id: bankAccount.cus_id } })
            : bankAccount;
        if (!activeBank) throw new Error('Bank account not found');

        await writeExpenseLedgerEntry(tx, {
          account: activeBank,
          amount: bankAmt,
          billNo,
          trnxType: 'BANK_PAYMENT',
          details: `Payment for ${updatedExpense.expense_title?.title || 'Expense'}: ${updatedExpense.exp_title}${paymentMethod === 'PARTIAL' ? ' (Partial bank payment)' : ''}${payment_reference ? ` - Ref: ${payment_reference}` : ''}`,
          updatedBy: validatedUpdatedBy,
          lId: nextLedgerId,
          cashPayment: 0,
          bankPayment: bankAmt,
        });
      }

      return updatedExpense;
    }, EXPENSE_TX_OPTIONS);

    return NextResponse.json(result);
  } catch (error) {
    console.error('Error updating expense:', error);
    return NextResponse.json(
      { error: `Failed to update expense: ${error.message}` },
      { status: 500 }
    );
  }
}

// DELETE - Delete expense (reverts ledger entries/balances if paid)
export async function DELETE(request) {
  const __branchScope = await initBranchScope(request);
  if (__branchScope.error) return __branchScope.error;
  const dayClosed = await rejectIfDayClosed();
  if (dayClosed) return dayClosed;

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id') ? parseInt(searchParams.get('id')) : null;

    if (!id) {
      return NextResponse.json({ error: 'Expense ID is required' }, { status: 400 });
    }

    // Get expense
    const expense = await prisma.expense.findUnique({
      where: { exp_id: id }
    });

    if (!expense) {
      return NextResponse.json({ error: 'Expense not found' }, { status: 404 });
    }

    await prisma.$transaction(async (tx) => {
      // Revert Cash balance
      if (expense.paid_from_account_id && parseFloat(expense.cash_amount || 0) > 0) {
        const cashAcc = await tx.customer.findUnique({
          where: { cus_id: expense.paid_from_account_id }
        });
        if (cashAcc) {
          await tx.customer.update({
            where: { cus_id: expense.paid_from_account_id },
            data: { cus_balance: parseFloat(cashAcc.cus_balance || 0) + parseFloat(expense.cash_amount) }
          });
        }
      }

      // Revert Bank balance
      if (expense.bank_account_id && parseFloat(expense.bank_amount || 0) > 0) {
        const bankAcc = await tx.customer.findUnique({
          where: { cus_id: expense.bank_account_id }
        });
        if (bankAcc) {
          await tx.customer.update({
            where: { cus_id: expense.bank_account_id },
            data: { cus_balance: parseFloat(bankAcc.cus_balance || 0) + parseFloat(expense.bank_amount) }
          });
        }
      }

      // Delete ledger entries
      await tx.ledger.deleteMany({
        where: { bill_no: `EXP-${id}` }
      });

      // Delete expense
      await tx.expense.delete({
        where: { exp_id: id }
      });
    }, EXPENSE_TX_OPTIONS);

    return NextResponse.json({ message: 'Expense deleted successfully' });
  } catch (error) {
    console.error('Error deleting expense:', error);
    return NextResponse.json(
      { error: `Failed to delete expense: ${error.message}` },
      { status: 500 }
    );
  }
}
