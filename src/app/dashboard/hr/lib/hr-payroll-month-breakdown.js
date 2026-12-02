import { resolveMonthGrossEarned, employeeJoinedAfterMonth } from '@/lib/hr-payroll';
import { plainAccountHeadline } from './hr-clearance-plain-summary';

/**
 * Full month salary story for Pay Salary UI (list + pay dialog).
 * Unmarked attendance = no pay line, no "unpaid days" deduction.
 */
export function buildEmployeeMonthBreakdown(payroll, preview, clearForm = {}, tabMonth, tabYear) {
  if (!payroll || !preview) return null;

  const m = parseInt(payroll.month ?? tabMonth, 10);
  const y = parseInt(payroll.year ?? tabYear, 10);
  const derived = preview.derived || {};
  const basic = parseFloat(payroll.basic_salary || 0);
  const monthDays = Math.max(1, parseInt(payroll.total_days ?? 30, 10));
  const leave = parseFloat(payroll.leave_days ?? payroll.leaves_taken ?? 0);
  const absent = parseFloat(payroll.absent_days ?? payroll.absents_taken ?? 0);
  const half = payroll.half_days ?? 0;
  const workedDays = Math.max(0, monthDays - leave);
  const present = payroll.days_present ?? workedDays;

  const perDay = basic / monthDays;
  const computedGross = Math.round((perDay * workedDays) * 100) / 100;
  const gross = parseFloat(derived.gross_earned ?? resolveMonthGrossEarned(payroll)) || computedGross;

  const excessAbs = parseFloat(derived.excess_absents ?? payroll.excess_absents ?? 0);
  const excessLeave = parseFloat(derived.excess_leaves ?? payroll.excess_leaves ?? 0);
  const extraAttPenalty = parseFloat(derived.total_deduction || 0);
  const bonus = parseFloat(clearForm.bonus ?? payroll.bonus ?? 0);
  const extraDed = parseFloat(clearForm.extra_deduction ?? payroll.other_deduction ?? 0);
  const deductOwed = clearForm.deduct_owed_amount !== undefined ? Boolean(clearForm.deduct_owed_amount) : true;
  const recovery = deductOwed
    ? parseFloat(
        preview.advanceAppliedThisMonth ?? preview.accountRecovery ?? preview.recoveryDeduction ?? payroll.advance_deduction ?? 0
      )
    : 0;

  const derivedNet = parseFloat(derived.net_salary);
  const computedNet = Math.max(0, Math.round((gross + bonus - extraDed - recovery) * 100) / 100);
  const monthNet = !Number.isNaN(derivedNet) && derivedNet > 0 ? derivedNet : computedNet;

  const prev = parseFloat(preview.prevBal ?? payroll.previous_balance ?? 0);
  const companyOwes = parseFloat(preview.ledgerPayableCredit ?? 0);
  const advWith = parseFloat(preview.advanceWithSalary ?? clearForm.advance_with_salary ?? 0);
  const previewTotal = parseFloat(preview.grandTotal);
  const computedTotal = Math.max(0, Math.round((monthNet + prev + companyOwes + advWith) * 100) / 100);
  const total = !Number.isNaN(previewTotal) && previewTotal > 0 ? previewTotal : computedTotal;

  const account = plainAccountHeadline(preview.signedClosing, String);
  const unmarked = parseFloat(payroll.unmarked_days ?? preview.unmarked_days ?? 0);
  const joinDate = payroll.employee?.join_date ?? payroll.join_date;
  const presentN = parseFloat(present ?? 0) || 0;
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
    label: 'Gross earned salary',
    amount: gross,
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
  if (recovery > 0.009) {
    moneyLines.push({ id: 'recovery', label: 'Advance deduction', amount: recovery, kind: 'sub' });
  }
  moneyLines.push({ id: 'monthnet', label: 'Net salary (this month)', amount: monthNet, kind: 'subtotal' });

  const accountLines = [];
  if (account.tone !== 'clear') {
    accountLines.push({
      id: 'acct',
      label: account.title,
      amount: Math.abs(parseFloat(preview.signedClosing || 0)),
      kind: account.tone === 'owe' ? 'sub' : 'add',
    });
  }
  if (companyOwes > 0.009) {
    accountLines.push({ id: 'co', label: 'You already owed them', amount: companyOwes, kind: 'add' });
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
    accountHeadline: account,
    afterPayment: preview.ledgerAfterClearance,
    beforePayment: preview.signedClosing,
  };
}
