import { resolveMonthGrossEarned, employeeJoinedAfterMonth } from '@/lib/hr-payroll';
import { plainAccountHeadline } from './hr-clearance-plain-summary';

function safeNum(v, fallback = 0) {
  if (v === '' || v === null || v === undefined) return fallback;
  const n = parseFloat(v);
  return Number.isNaN(n) ? fallback : n;
}

/**
 * Full month salary story for Pay Salary UI (list + pay dialog).
 * Unmarked attendance = no pay line, no "unpaid days" deduction.
 */
export function buildEmployeeMonthBreakdown(payroll, preview, clearForm = {}, tabMonth, tabYear) {
  if (!payroll || !preview) return null;

  const m = parseInt(payroll.month ?? tabMonth, 10);
  const y = parseInt(payroll.year ?? tabYear, 10);
  const derived = preview.derived || {};
  const basic = safeNum(payroll.basic_salary, 0);
  const monthDays = Math.max(1, parseInt(payroll.total_days ?? 30, 10));
  const leave = safeNum(payroll.leave_days ?? payroll.leaves_taken, 0);
  const absent = safeNum(payroll.absent_days ?? payroll.absents_taken, 0);
  const half = payroll.half_days ?? 0;
  const defaultWorked = Math.max(0, monthDays - leave);
  const hasExplicitPresent = payroll.days_present != null && payroll.days_present !== '' && !Number.isNaN(parseFloat(payroll.days_present));
  const workedDays = hasExplicitPresent
    ? Math.min(monthDays, Math.max(0, parseFloat(payroll.days_present)))
    : defaultWorked;
  const present = payroll.days_present ?? workedDays;

  const perDay = basic / monthDays;
  const computedGross = Math.round((perDay * workedDays) * 100) / 100;
  const rawGrossEarned = safeNum(
    preview.rawGrossEarned ?? (basic > 0 ? computedGross : resolveMonthGrossEarned(payroll)),
    computedGross
  );

  const includeCurrentSalary = clearForm.include_current_salary !== undefined
    ? Boolean(clearForm.include_current_salary)
    : (preview.includeCurrentSalary !== undefined ? Boolean(preview.includeCurrentSalary) : true);
  const deductOwed = clearForm.deduct_owed_amount !== undefined
    ? Boolean(clearForm.deduct_owed_amount)
    : (preview.deductOwedAmount !== undefined ? Boolean(preview.deductOwedAmount) : true);
  const deductAdvance = clearForm.deduct_advance_amount !== undefined
    ? Boolean(clearForm.deduct_advance_amount)
    : (preview.deductAdvanceAmount !== undefined ? Boolean(preview.deductAdvanceAmount) : deductOwed);

  const gross = includeCurrentSalary ? rawGrossEarned : 0;

  const extraAttPenalty = safeNum(derived.total_deduction, 0);
  const bonus = safeNum(clearForm.bonus, safeNum(payroll.bonus, 0));
  const extraDed = safeNum(clearForm.extra_deduction, safeNum(payroll.other_deduction, 0));

  const rawAdvanceAmount = safeNum(
    preview.rawAdvanceAmount,
    safeNum(payroll.advance_this_month, 0) + safeNum(payroll.advance_previous, 0)
  );
  const rawOweAmount = safeNum(preview.rawOweAmount, 0);
  const rawCompanyOwesAmount = safeNum(preview.rawCompanyOwesAmount, 0);

  const advanceDeducted = safeNum(preview.advanceDeductedApplied, 0);
  const oweDeducted = safeNum(preview.oweDeductedApplied, 0);
  const recovery = Math.round((advanceDeducted + oweDeducted) * 100) / 100;

  const monthNet = derived.net_salary !== undefined && derived.net_salary !== null && !Number.isNaN(parseFloat(derived.net_salary))
    ? parseFloat(derived.net_salary)
    : (includeCurrentSalary ? Math.max(0, Math.round((gross + bonus - extraDed - recovery) * 100) / 100) : 0);

  const prev = safeNum(preview.prevBal ?? payroll.previous_balance, 0);
  const companyOwes = safeNum(preview.ledgerPayableCredit, 0);
  const advWith = safeNum(preview.advanceWithSalary ?? clearForm.advance_with_salary, 0);
  const total = preview.grandTotal !== undefined && preview.grandTotal !== null && !Number.isNaN(parseFloat(preview.grandTotal))
    ? parseFloat(preview.grandTotal)
    : Math.max(0, Math.round((monthNet + prev + companyOwes + advWith) * 100) / 100);

  const account = plainAccountHeadline(preview.signedClosing, String);
  const unmarked = safeNum(payroll.unmarked_days ?? preview.unmarked_days, 0);
  const joinDate = payroll.employee?.join_date ?? payroll.join_date;
  let attendanceHint = '';
  if (employeeJoinedAfterMonth(joinDate, m, y)) {
    attendanceHint = 'Join date is after this month — payroll cannot count days. Set join date earlier or open the correct month.';
  }

  const moneyLines = [];

  moneyLines.push({ id: 'basic', label: 'Salary rate', amount: basic, kind: 'info' });
  const earnedNotes = [`${workedDays} worked day(s) (${monthDays} total − ${leave} leave)`];
  if (perDay > 0) {
    earnedNotes.push(`Per day: Rs ${Math.round(perDay).toLocaleString()}`);
  }
  moneyLines.push({
    id: 'earned',
    label: 'Current salary (earned)',
    amount: rawGrossEarned,
    appliedAmount: gross,
    checked: includeCurrentSalary,
    kind: 'base',
    note: earnedNotes.join(' · '),
  });

  if (extraAttPenalty > 0.009) {
    moneyLines.push({ id: 'penalty', label: 'Extra attendance cut', amount: extraAttPenalty, kind: 'sub' });
  }
  if (bonus > 0.009) {
    moneyLines.push({ id: 'bonus', label: 'Bonus', amount: bonus, kind: 'add' });
  }
  if (extraDed > 0.009) {
    moneyLines.push({ id: 'extra', label: 'Extra cut', amount: extraDed, kind: 'sub' });
  }
  if (advanceDeducted > 0.009) {
    moneyLines.push({ id: 'adv_applied', label: 'Advance deduction', amount: advanceDeducted, kind: 'sub' });
  }
  if (oweDeducted > 0.009) {
    moneyLines.push({ id: 'owe_applied', label: 'Owe amount deduction', amount: oweDeducted, kind: 'sub' });
  }
  moneyLines.push({ id: 'monthnet', label: 'Net salary (this month)', amount: monthNet, kind: 'subtotal' });

  const accountLines = [];
  if (rawAdvanceAmount > 0.009) {
    accountLines.push({
      id: 'advance',
      label: 'Advance amount',
      amount: rawAdvanceAmount,
      kind: 'sub',
      checked: deductAdvance,
    });
  }
  if (rawOweAmount > 0.009) {
    accountLines.push({
      id: 'owe',
      label: 'Owe amount (Employee owes you)',
      amount: rawOweAmount,
      kind: 'sub',
      checked: deductOwed,
    });
  } else if (rawCompanyOwesAmount > 0.009) {
    accountLines.push({
      id: 'company_owes',
      label: 'Previous account balance (You owe employee)',
      amount: rawCompanyOwesAmount,
      kind: 'add',
      checked: deductOwed,
    });
  }
  if (prev > 0.009) {
    accountLines.push({ id: 'prev', label: 'Last month still unpaid', amount: prev, kind: 'add' });
  }
  if (advWith > 0.009) {
    accountLines.push({ id: 'advw', label: 'Advance with this payment', amount: advWith, kind: 'add' });
  }

  return {
    attendance: {
      present: present ?? '—',
      leave,
      absent,
      half,
      unmarked: unmarked > 0.009 ? Math.round(unmarked) : '—',
      monthDays,
      hint: attendanceHint,
    },
    moneyLines,
    accountLines,
    total,
    monthNet,
    rawGrossEarned,
    includeCurrentSalary,
    rawAdvanceAmount,
    deductAdvance,
    rawOweAmount,
    rawCompanyOwesAmount,
    deductOwed,
    shiftedToBalance: safeNum(preview.shiftedToBalance, 0),
    accountHeadline: account,
    afterPayment: preview.ledgerAfterClearance,
    beforePayment: preview.signedClosing,
  };
}
