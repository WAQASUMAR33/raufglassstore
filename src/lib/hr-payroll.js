/**
 * Shared HR payroll & attendance aggregation logic.
 */

/** Parse any date input to { year, month, day } without timezone drift */
export function parseDateOnly(dateInput) {
  if (!dateInput) return null;
  if (typeof dateInput === 'string') {
    const m = dateInput.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return { year: +m[1], month: +m[2], day: +m[3] };
  }
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return null;
  return { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() };
}

export function toDateKey(dateInput) {
  const p = parseDateOnly(dateInput);
  if (!p) return null;
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

export function compareDateParts(a, b) {
  const pa = parseDateOnly(a);
  const pb = parseDateOnly(b);
  if (!pa || !pb) return 0;
  if (pa.year !== pb.year) return pa.year - pb.year;
  if (pa.month !== pb.month) return pa.month - pb.month;
  return pa.day - pb.day;
}

export function toLocalDate(dateInput) {
  const p = parseDateOnly(dateInput);
  if (!p) return null;
  return new Date(p.year, p.month - 1, p.day);
}

/** Local midnight bounds for finding attendance on a calendar day (fixes timezone upsert mismatches) */
export function attendanceDayBounds(dateInput) {
  const p = parseDateOnly(dateInput);
  if (!p) return null;
  const start = new Date(p.year, p.month - 1, p.day, 0, 0, 0, 0);
  const end = new Date(p.year, p.month - 1, p.day + 1, 0, 0, 0, 0);
  const storageDate = new Date(p.year, p.month - 1, p.day, 12, 0, 0, 0);
  return { start, end, storageDate };
}

export function getDaysInMonth(month, year) {
  return new Date(year, month, 0).getDate();
}

/** Last day in a month/year that counts for payroll (today for current month, month-end for past months) */
export function getPayrollPeriodEndDay(month, year, asOfDate = new Date()) {
  const daysInMonth = getDaysInMonth(month, year);
  const asOf = new Date(asOfDate);
  asOf.setHours(0, 0, 0, 0);

  const monthIndex = month - 1;
  // Month is entirely after "as of" (e.g. paying a future month) — use full calendar month, not zero days.
  if (asOf.getFullYear() < year || (asOf.getFullYear() === year && asOf.getMonth() < monthIndex)) {
    return daysInMonth;
  }
  if (asOf.getFullYear() > year || (asOf.getFullYear() === year && asOf.getMonth() > monthIndex)) {
    return daysInMonth;
  }
  return Math.min(asOf.getDate(), daysInMonth);
}

export function employeeJoinedAfterMonth(empJoinDate, month, year) {
  if (!empJoinDate) return false;
  const join = parseDateOnly(empJoinDate);
  if (!join) return false;
  if (join.year > year) return true;
  if (join.year === year && join.month > month) return true;
  return false;
}

export function buildEmployeeAttendanceMap(records = []) {
  const map = {};
  for (const row of records) {
    const key = toDateKey(row.att_date);
    if (!key) continue;
    if (!map[row.emp_id]) map[row.emp_id] = {};
    map[row.emp_id][key] = row;
  }
  return map;
}

/** Branch-wide off days: every eligible employee has HOLIDAY saved for that date */
export function detectBranchOffDays(employees, attendanceRecords, month, year, asOfDate = new Date()) {
  const lastDay = getPayrollPeriodEndDay(month, year, asOfDate);
  const attMap = buildEmployeeAttendanceMap(attendanceRecords);
  const offDays = [];

  for (let day = 1; day <= lastDay; day++) {
    const dateKey = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const eligible = employees.filter((emp) => {
      const join = parseDateOnly(emp.join_date);
      if (!join) return true;
      if (join.year > year || (join.year === year && join.month > month)) return false;
      if (join.year === year && join.month === month && join.day > day) return false;
      return true;
    });
    if (
      eligible.length > 0 &&
      eligible.every((emp) => attMap[emp.emp_id]?.[dateKey]?.status === 'HOLIDAY')
    ) {
      offDays.push(day);
    }
  }
  return offDays;
}

/**
 * Aggregate one employee's month for payroll.
 * - PRESENT / HOLIDAY (off day) = full paid day, no deduction
 * - LEAVE = leave unit (allowed leaves applied in calcPayroll)
 * - ABSENT = absent unit (allowed absents applied in calcPayroll)
 * - Unmarked (no record) = ignored — no pay, no absent, no extra deduction (mark day when ready)
 * - HALF_DAY = 0.5 paid present (shown in Half column; not counted as absent)
 * - offDays: only used for sheet UI; payroll needs explicit HOLIDAY/PRESENT mark to pay that day
 */
export function aggregateAttendanceForPayroll({
  month,
  year,
  attendanceRecords = [],
  joinDate = null,
  asOfDate = new Date(),
  offDays = [],
}) {
  const daysInMonth = getDaysInMonth(month, year);
  let lastDay = getPayrollPeriodEndDay(month, year, asOfDate);
  const byDate = {};
  for (const r of attendanceRecords) {
    const key = toDateKey(r.att_date);
    if (key) byDate[key] = r.status;
  }

  if (lastDay <= 0) {
    const hasMarksInMonth = Object.keys(byDate).some((key) => {
      const parts = parseDateOnly(key);
      return parts && parts.year === year && parts.month === month;
    });
    if (hasMarksInMonth) lastDay = daysInMonth;
  }

  let totalDays = 0;
  let presentUnits = 0;
  let leaveUnits = 0;
  let absentUnits = 0;
  let presentDays = 0;
  let leaveDays = 0;
  let absentDays = 0;
  let halfDays = 0;
  let holidayDays = 0;
  let unmarkedDays = 0;

  const join = parseDateOnly(joinDate);

  if (join && (join.year > year || (join.year === year && join.month > month))) {
    return {
      total_days: 0,
      days_present: 0,
      leaves_taken: 0,
      absents_taken: 0,
      present_days: 0,
      leave_days: 0,
      absent_days: 0,
      half_days: 0,
      holiday_days: 0,
      unmarked_days: 0,
    };
  }

  let periodStart = 1;
  if (join && join.year === year && join.month === month) {
    periodStart = join.day;
  }

  for (const key of Object.keys(byDate)) {
    const parts = parseDateOnly(key);
    if (parts && parts.year === year && parts.month === month && parts.day <= lastDay) {
      periodStart = Math.min(periodStart, parts.day);
    }
  }

  for (let day = periodStart; day <= lastDay; day++) {
    totalDays += 1;
    const key = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const status = byDate[key];

    if (!status) {
      unmarkedDays += 1;
      continue;
    }

    switch (status) {
      case 'PRESENT':
        presentUnits += 1;
        presentDays += 1;
        break;
      case 'HOLIDAY':
        presentUnits += 1;
        presentDays += 1;
        holidayDays += 1;
        break;
      case 'LEAVE':
        leaveUnits += 1;
        leaveDays += 1;
        break;
      case 'HALF_DAY':
        presentUnits += 0.5;
        halfDays += 1;
        break;
      case 'ABSENT':
        absentUnits += 1;
        absentDays += 1;
        break;
      default:
        break;
    }
  }

  if (totalDays === 0) {
    return {
      total_days: 0,
      days_present: 0,
      leaves_taken: 0,
      absents_taken: 0,
      present_days: 0,
      leave_days: 0,
      absent_days: 0,
      half_days: 0,
      holiday_days: 0,
      unmarked_days: 0,
    };
  }

  return {
    total_days: totalDays,
    days_present: Math.round(presentUnits * 10) / 10,
    leaves_taken: Math.round(leaveUnits * 10) / 10,
    absents_taken: Math.round(absentUnits * 10) / 10,
    present_days: presentDays,
    leave_days: leaveDays,
    absent_days: absentDays,
    half_days: halfDays,
    holiday_days: holidayDays,
    unmarked_days: unmarkedDays,
  };
}

export function getPrevMonth(month, year) {
  if (month <= 1) return { month: 12, year: year - 1 };
  return { month: month - 1, year };
}

/** Split pending advances into this month vs carried from earlier months */
export function splitPendingAdvances(advances = [], month, year) {
  const monthStart = new Date(year, month - 1, 1);
  const monthEnd = new Date(year, month, 1);
  let advanceThisMonth = 0;
  let advancePrevious = 0;

  for (const a of advances) {
    const amt = parseFloat(a.amount || 0);
    if (!amt) continue;
    const d = new Date(a.advance_date);
    if (Number.isNaN(d.getTime())) {
      advancePrevious += amt;
      continue;
    }
    d.setHours(0, 0, 0, 0);
    if (d >= monthStart && d < monthEnd) advanceThisMonth += amt;
    else if (d < monthStart) advancePrevious += amt;
    else advanceThisMonth += amt;
  }

  return {
    advance_this_month: Math.round(advanceThisMonth * 100) / 100,
    advance_previous: Math.round(advancePrevious * 100) / 100,
    advance_total: Math.round((advanceThisMonth + advancePrevious) * 100) / 100,
  };
}

/**
 * Signed employee balance (+ employee owes, − company owes).
 * Use employees.opening_balance only when there is no ledger closing value yet (null/undefined).
 * A ledger closing of 0 is valid — do not fall back to opening (that caused stale opening deductions).
 */
export function resolveEmployeeReceivableBalance(ledgerClosing, openingBalance) {
  const opening = parseFloat(openingBalance ?? 0);
  if (ledgerClosing != null && ledgerClosing !== '' && !Number.isNaN(parseFloat(ledgerClosing))) {
    return parseFloat(ledgerClosing);
  }
  return opening;
}

/**
 * Amount to recover from salary this month (+ = employee owes on ledger).
 * Pending advances are already on the ledger when synced — do not double-count with max(pending).
 */
export function resolvePayrollAdvanceDeduction(ledgerClosing, openingBalance, pendingAdvanceSum = 0) {
  const signed = resolveEmployeeReceivableBalance(ledgerClosing, openingBalance);
  const fromLedger = Math.max(0, signed);
  const pending = Math.max(0, parseFloat(pendingAdvanceSum || 0));
  if (fromLedger > 0.009) return fromLedger;
  return pending;
}

/** + = employee owes (deduct from pay). − = company owes (add to cash payable). */
export function splitEmployeeLedgerForPayroll(signedBalance) {
  const signed = parseFloat(signedBalance ?? 0);
  return {
    signed,
    recoverFromSalary: Math.max(0, signed),
    addToPayable: Math.max(0, -signed),
  };
}

/**
 * Deduction display for marked excess leave/absent only — unmarked days are not "unpaid" cuts.
 */
export function resolveAbsentDeductionFromBasic(row, derived, month, year) {
  const basic = parseFloat(row?.basic_salary ?? 0);
  if (!derived || basic <= 0.009) {
    return { amount: 0, perDay: 0, unpaidDays: 0, excessAbsents: 0, excessLeaves: 0, detail: '' };
  }
  const m = parseInt(month, 10);
  const y = parseInt(year, 10);
  const excessAbsents = parseFloat(derived.excess_absents ?? 0);
  const excessLeaves = parseFloat(derived.excess_leaves ?? 0);
  const perDay = parseFloat(derived.deduction_per_day ?? 0)
    || basic / Math.max(1, getDaysInMonth(m, y));
  const unpaidDays = Math.round((excessAbsents + excessLeaves) * 10) / 10;
  const amount = Math.round(unpaidDays * perDay * 100) / 100;
  let detail = '';
  if (amount > 0.009) {
    const parts = [];
    if (excessAbsents > 0.009) parts.push(`${excessAbsents} absent over limit`);
    if (excessLeaves > 0.009) parts.push(`${excessLeaves} leave over limit`);
    detail = `${parts.join(', ')} · ${Math.round(perDay * 100) / 100}/day`;
  }
  return { amount, perDay, unpaidDays, excessAbsents, excessLeaves, detail };
}

/** Att Ded column: only marked excess leave/absent — unmarked days do not show here. */
export function resolveMonthAttDedDisplay(row = {}, tabMonth, tabYear) {
  const legacy = parseFloat(row.total_deduction ?? 0);
  if (legacy > 0.009) return legacy;
  const excessAbs = parseFloat(row.excess_absents ?? 0);
  const excessLeave = parseFloat(row.excess_leaves ?? 0);
  if (excessAbs <= 0.009 && excessLeave <= 0.009) return 0;
  const m = parseInt(row.month ?? tabMonth, 10);
  const y = parseInt(row.year ?? tabYear, 10);
  if (!m || !y) return 0;
  const perDay = parseFloat(row.deduction_per_day ?? 0)
    || parseFloat(row.basic_salary ?? 0) / Math.max(1, getDaysInMonth(m, y));
  return Math.round((excessAbs + excessLeave) * perDay * 100) / 100;
}

function safeNum(v, fallback = 0) {
  if (v === '' || v === null || v === undefined) return fallback;
  const n = parseFloat(v);
  return Number.isNaN(n) ? fallback : n;
}

/**
 * Split employee balance cleanly into pending salary advances vs non-advance account balance,
 * avoiding double-counting advances that are already posted to employee_ledger.
 */
export function splitEmployeeClearanceBalances({
  signedClosing = 0,
  pendingAdvanceTotal = 0,
  nonAdvanceBalance = null,
} = {}) {
  const signed = Math.round(safeNum(signedClosing, 0) * 100) / 100;
  const pendingAdv = Math.max(0, Math.round(safeNum(pendingAdvanceTotal, 0) * 100) / 100);
  let otherSigned;
  if (nonAdvanceBalance !== null && nonAdvanceBalance !== undefined && nonAdvanceBalance !== '' && !Number.isNaN(parseFloat(nonAdvanceBalance))) {
    otherSigned = Math.round(parseFloat(nonAdvanceBalance) * 100) / 100;
  } else if (pendingAdv > 0.009) {
    // Pending advances are posted as DEBIT on employee_ledger when synced.
    // If ledger has positive or negative balance reflecting them, subtract pendingAdv;
    // if ledger is strictly 0 while pendingAdv > 0 (unsynced legacy row), other balance is 0.
    if (Math.abs(signed) < 0.009) {
      otherSigned = 0;
    } else {
      otherSigned = Math.round((signed - pendingAdv) * 100) / 100;
    }
  } else {
    otherSigned = signed;
  }

  return {
    signedClosing: signed,
    advanceAmount: pendingAdv,
    otherSigned,
    employeeOwesOther: Math.max(0, otherSigned),
    companyOwesEmployee: Math.max(0, -otherSigned),
  };
}

/** Project employee ledger (+ owes / − company owes) after this clearance. */
export function previewEmployeeLedgerAfterClearance({
  signedClosing = 0,
  advanceAppliedThisMonth = 0,
  advanceWithSalary = 0,
  ledgerPayableCredit = 0,
  shiftedToBalance = 0,
} = {}) {
  let after = safeNum(signedClosing, 0);
  after -= safeNum(advanceAppliedThisMonth, 0);
  if (safeNum(ledgerPayableCredit, 0) > 0.009) {
    after += safeNum(ledgerPayableCredit, 0);
  }
  after += safeNum(advanceWithSalary, 0);
  if (safeNum(shiftedToBalance, 0) > 0.009) {
    after -= safeNum(shiftedToBalance, 0);
  }
  return Math.round(after * 100) / 100;
}

/**
 * Salary clearance preview — supports independent checkboxes for:
 * 1. Current Salary (include_current_salary)
 * 2. Advance Amount (deduct_advance_amount)
 * 3. Owe / Account Balance (deduct_owed_amount)
 * Plus Partial Pay with remaining shifted to employee account balance.
 */
export function previewClearancePayroll(row, form = {}, tabMonth, tabYear) {
  if (!row) return null;
  const m = parseInt(row.month ?? tabMonth, 10);
  const y = parseInt(row.year ?? tabYear, 10);
  const openingBal = safeNum(row.employee_opening_balance ?? row.employee?.opening_balance, 0);
  const ledgerLoaded = row.employee_ledger_closing != null
    && row.employee_ledger_closing !== ''
    && !Number.isNaN(parseFloat(row.employee_ledger_closing));
  const signedClosing = ledgerLoaded
    ? resolveEmployeeReceivableBalance(row.employee_ledger_closing, openingBal)
    : resolveEmployeeReceivableBalance(0, openingBal);
  const pendingSum = Math.round((safeNum(row.advance_previous, 0) + safeNum(row.advance_this_month, 0)) * 100) / 100;
  const accountRecovery = ledgerLoaded
    ? resolvePayrollAdvanceDeduction(row.employee_ledger_closing, openingBal, pendingSum)
    : safeNum(row.advance_deduction, 0)
      || resolvePayrollAdvanceDeduction(0, openingBal, pendingSum);

  const balanceParts = splitEmployeeClearanceBalances({
    signedClosing,
    pendingAdvanceTotal: pendingSum,
    nonAdvanceBalance: row.non_advance_ledger_balance,
  });

  const snap = row.clearance_snapshot;
  if (row.status === 'PAID' && snap) {
    const monthNet = safeNum(snap.month_net ?? row.net_salary, 0);
    const grandTotal = safeNum(snap.total_payable ?? snap.amount_paid ?? row.total_payable, monthNet);
    const grossEarned = safeNum(snap.month_gross_earned ?? row.gross_earned, monthNet);
    const advanceAppliedThisMonth = safeNum(snap.advance_settled_on_ledger, 0) + safeNum(snap.opening_balance_recovered, 0)
      || safeNum(snap.advance_this_month ?? row.advance_deduction, 0);
    const prevBal = safeNum(snap.previous_balance ?? row.previous_balance, 0);
    const advanceWithSalary = safeNum(snap.advance_with_salary ?? row.advance_with_salary, 0);
    const shiftedToBalance = safeNum(snap.salary_underpaid_carry ?? snap.shifted_to_balance, 0);

    return {
      month: m,
      year: y,
      derived: {
        basic_salary: safeNum(row.basic_salary, 0),
        total_days: row.total_days,
        days_present: safeNum(snap.days_present ?? row.days_present, 0),
        leaves_taken: safeNum(snap.leaves_taken ?? row.leaves_taken, 0),
        absents_taken: 0,
        paid_days: safeNum(snap.paid_days ?? row.paid_days, 0),
        deduction_per_day: safeNum(snap.daily_rate ?? row.deduction_per_day, 0),
        total_deduction: 0,
        advance_deduction: advanceAppliedThisMonth,
        bonus: safeNum(snap.bonus ?? row.bonus, 0),
        other_deduction: safeNum(snap.other_deduction ?? row.other_deduction, 0),
        gross_earned: grossEarned,
        net_salary: monthNet,
      },
      unmarked_days: 0,
      monthNetAttendance: grossEarned,
      accountRecovery,
      advanceAppliedThisMonth,
      advanceDeductedApplied: safeNum(snap.advance_settled_on_ledger, 0),
      oweDeductedApplied: safeNum(snap.opening_balance_recovered, 0),
      rawAdvanceAmount: balanceParts.advanceAmount,
      rawOweAmount: balanceParts.employeeOwesOther,
      rawCompanyOwesAmount: balanceParts.companyOwesEmployee,
      rawGrossEarned: grossEarned,
      includeCurrentSalary: snap.include_current_salary !== false,
      deductAdvanceAmount: snap.deduct_advance_amount !== false,
      deductOwedAmount: snap.deduct_owed_amount !== false,
      absentDeduction: 0,
      ledgerAfterClearance: safeNum(snap.employee_ledger_closing_after, 0),
      ledgerPayableCredit: safeNum(snap.ledger_payable_settled ?? snap.ledger_payable_credit, 0),
      signedClosing,
      openingBal,
      prevBal,
      advanceWithSalary,
      shiftedToBalance,
      grandTotal,
      ledgerOwed: Math.max(0, signedClosing),
    };
  }

  const basicSalary = safeNum(row.basic_salary, 0);
  const totalDays = Math.max(1, parseInt(row.total_days || 30, 10));
  const leavesTaken = safeNum(row.leaves_taken ?? row.leave_days, 0);
  const bonus = safeNum(form.bonus, safeNum(row.bonus, 0));
  const otherDed = safeNum(form.extra_deduction, safeNum(row.other_deduction, 0));
  const defaultWorked = Math.max(0, totalDays - leavesTaken);
  const hasExplicitPresent = row.days_present != null && row.days_present !== '' && !Number.isNaN(parseFloat(row.days_present));
  const workedDays = hasExplicitPresent
    ? Math.min(totalDays, Math.max(0, parseFloat(row.days_present)))
    : defaultWorked;
  const perDay = basicSalary / totalDays;
  const rawGrossEarned = basicSalary > 0
    ? Math.round((perDay * workedDays) * 100) / 100
    : safeNum(row.gross_earned ?? row.month_gross_earned, 0);

  const includeCurrentSalary = form.include_current_salary !== undefined
    ? Boolean(form.include_current_salary)
    : true;
  const deductOwed = form.deduct_owed_amount !== undefined
    ? Boolean(form.deduct_owed_amount)
    : true;
  const deductAdvance = form.deduct_advance_amount !== undefined
    ? Boolean(form.deduct_advance_amount)
    : deductOwed;

  const rawAdvanceAmount = balanceParts.advanceAmount;
  const rawOweAmount = balanceParts.employeeOwesOther;
  const rawCompanyOwesAmount = balanceParts.companyOwesEmployee;

  const earnedComponent = includeCurrentSalary ? rawGrossEarned : 0;
  const prevBal = safeNum(row.previous_balance, 0);
  const companyOwesApplied = deductOwed ? rawCompanyOwesAmount : 0;

  const availablePool = Math.max(
    0,
    Math.round((earnedComponent + bonus - otherDed + companyOwesApplied + prevBal) * 100) / 100
  );

  const requestedAdvance = deductAdvance ? rawAdvanceAmount : 0;
  const requestedOwe = deductOwed ? rawOweAmount : 0;

  const advanceDeductedApplied = Math.min(requestedAdvance, availablePool);
  const remainingAfterAdv = Math.max(0, Math.round((availablePool - advanceDeductedApplied) * 100) / 100);
  const oweDeductedApplied = Math.min(requestedOwe, remainingAfterAdv);
  const advanceAppliedThisMonth = Math.round((advanceDeductedApplied + oweDeductedApplied) * 100) / 100;

  const currentMonthGrossWithAdj = includeCurrentSalary
    ? Math.max(0, Math.round((rawGrossEarned + bonus - otherDed) * 100) / 100)
    : 0;
  const monthNet = includeCurrentSalary
    ? Math.max(0, Math.round((currentMonthGrossWithAdj - Math.min(advanceAppliedThisMonth, currentMonthGrossWithAdj)) * 100) / 100)
    : 0;

  const advanceWithSalary = safeNum(form.advance_with_salary, 0);
  const grandTotal = Math.max(
    0,
    Math.round((availablePool - advanceAppliedThisMonth + advanceWithSalary) * 100) / 100
  );

  const hasFormPayment = form && (
    form.payment_option === 'PARTIAL_SHIFT'
    || form.cash_amount !== undefined
    || form.bank_amount !== undefined
  );
  const formPaidNow = hasFormPayment
    ? Math.round((safeNum(form.cash_amount, 0) + safeNum(form.bank_amount, 0)) * 100) / 100
    : grandTotal;
  const shiftedToBalance = hasFormPayment && form.payment_option === 'PARTIAL_SHIFT'
    ? Math.max(0, Math.round((grandTotal - Math.min(formPaidNow, grandTotal)) * 100) / 100)
    : (hasFormPayment && formPaidNow > 0 && formPaidNow < grandTotal
      ? Math.max(0, Math.round((grandTotal - formPaidNow) * 100) / 100)
      : 0);

  const ledgerAfterClearance = previewEmployeeLedgerAfterClearance({
    signedClosing,
    advanceAppliedThisMonth,
    advanceWithSalary,
    ledgerPayableCredit: companyOwesApplied,
    shiftedToBalance,
  });

  const derived = {
    basic_salary: basicSalary,
    total_days: totalDays,
    days_present: workedDays,
    leaves_taken: leavesTaken,
    absents_taken: 0,
    excess_leaves: 0,
    excess_absents: 0,
    deduction_per_day: Math.round(perDay * 100) / 100,
    total_deduction: 0,
    paid_days: workedDays,
    advance_deduction: advanceAppliedThisMonth,
    bonus,
    other_deduction: otherDed,
    gross_earned: earnedComponent,
    net_salary: monthNet,
  };

  return {
    month: m,
    year: y,
    derived,
    unmarked_days: 0,
    monthNetAttendance: earnedComponent,
    accountRecovery,
    advanceAppliedThisMonth,
    advanceDeductedApplied,
    oweDeductedApplied,
    rawAdvanceAmount,
    rawOweAmount,
    rawCompanyOwesAmount,
    rawGrossEarned,
    includeCurrentSalary,
    deductAdvanceAmount: deductAdvance,
    deductOwedAmount: deductOwed,
    absentDeduction: 0,
    ledgerAfterClearance,
    ledgerPayableCredit: companyOwesApplied,
    signedClosing,
    openingBal,
    prevBal,
    advanceWithSalary,
    shiftedToBalance,
    grandTotal,
    ledgerOwed: Math.max(0, signedClosing),
  };
}

export function calcTotalPayable({
  monthNet = 0,
  previousBalance = 0,
  advanceWithSalary = 0,
  ledgerPayableCredit = 0,
} = {}) {
  const total =
    parseFloat(monthNet || 0)
    + parseFloat(previousBalance || 0)
    + parseFloat(advanceWithSalary || 0)
    + parseFloat(ledgerPayableCredit || 0);
  return Math.max(0, Math.round(total * 100) / 100);
}

/** Gross earned this month before advance deduction (attendance + bonus − other). */
export function resolveMonthGrossEarned(row = {}) {
  if (row.month_gross_earned != null && !Number.isNaN(parseFloat(row.month_gross_earned))) {
    return parseFloat(row.month_gross_earned);
  }
  if (row.gross_earned != null && !Number.isNaN(parseFloat(row.gross_earned)) && parseFloat(row.gross_earned) > 0) {
    return parseFloat(row.gross_earned);
  }
  const basic = parseFloat(row.basic_salary || 0);
  const td = Math.max(1, parseInt(row.total_days || 30, 10));
  const lv = parseFloat(row.leaves_taken ?? row.leave_days ?? 0);
  const worked = Math.max(0, td - lv);
  if (basic > 0) {
    return Math.round(((basic / td) * worked) * 100) / 100;
  }
  const net = parseFloat(row.month_net ?? row.net_salary ?? 0);
  const advance = parseFloat(row.advance_deduction ?? row.advance_this_month ?? 0);
  return Math.max(0, Math.round((net + advance) * 100) / 100);
}

/** This month's salary from attendance (after excess leave/absent ded, before employee account/advance). */
export function resolveMonthAttendanceNet(row = {}) {
  if (row.month_net_attendance != null && !Number.isNaN(parseFloat(row.month_net_attendance))) {
    return parseFloat(row.month_net_attendance);
  }
  const gross = resolveMonthGrossEarned(row);
  const attDed = parseFloat(row.total_deduction ?? 0);
  return Math.max(0, Math.round((gross - attDed) * 100) / 100);
}

/** Net attendance pay before ledger/advance recovery (same as calcPayroll before advance). */
export function resolveMonthEarnAfterAttendance(row = {}) {
  return resolveMonthAttendanceNet(row);
}

/** Signed employee ledger (+ employee owes, − company owes), including opening when ledger is zero. */
export function resolveSignedLedgerBalance(row = {}) {
  const closing = row.employee_ledger_closing;
  const opening = parseFloat(row.employee_opening_balance ?? row.employee?.opening_balance ?? 0);
  if (closing != null && closing !== '' && !Number.isNaN(parseFloat(closing))) {
    return resolveEmployeeReceivableBalance(closing, opening);
  }
  return opening;
}

/** Ledger recovery cannot exceed this month's net attendance pay (paid days from basic, not full basic). */
export function capLedgerRecoveryToEarned(derived, ledgerRecovery) {
  const earnAfterAtt = Math.max(
    0,
    parseFloat(derived?.gross_earned ?? 0) - parseFloat(derived?.total_deduction ?? 0)
  );
  const recovery = Math.max(0, parseFloat(ledgerRecovery ?? 0));
  return Math.min(recovery, Math.round(earnAfterAtt * 100) / 100);
}

/** Run calcPayroll with advance/ledger recovery capped to this month's earned amount. */
export function calcPayrollWithCappedAdvance(calcInput, ledgerRecovery) {
  const recovery = Math.max(0, parseFloat(ledgerRecovery ?? 0));
  let derived = calcPayroll({ ...calcInput, advance_deduction: recovery });
  const capped = capLedgerRecoveryToEarned(derived, recovery);
  if (Math.abs(capped - recovery) > 0.009) {
    derived = calcPayroll({ ...calcInput, advance_deduction: capped });
  }
  return { ...derived, advance_deduction: capped };
}

/** Net pay for this month after attendance and capped ledger/advance recovery. */
export function computeMonthNetFromParts(row = {}) {
  const basic = parseFloat(row.basic_salary || 0);
  const td = Math.max(1, parseInt(row.total_days || 30, 10));
  const lv = parseFloat(row.leaves_taken ?? row.leave_days ?? 0);
  const adv = parseFloat(
    row.advance_deduction ?? row.employee_ledger_balance ?? row.ledger_receivable ?? 0
  );
  const bonus = parseFloat(row.bonus || 0);
  const otherDed = parseFloat(row.other_deduction || 0);
  const worked = Math.max(0, td - lv);
  const gross = basic > 0 ? Math.round(((basic / td) * worked) * 100) / 100 : resolveMonthGrossEarned(row);
  const advanceApplied = Math.min(Math.max(0, adv), gross);
  return Math.max(0, Math.round((gross + bonus - otherDed - advanceApplied) * 100) / 100);
}

/** Net pay for this month after attendance, advance/ledger recovery, bonus, and other deductions. */
export function resolveMonthNetPay(row = {}) {
  const snap = row.clearance_snapshot;
  if (row.status === 'PAID') {
    if (snap?.month_net != null && !Number.isNaN(parseFloat(snap.month_net))) {
      return parseFloat(snap.month_net);
    }
    if (row.month_net != null && !Number.isNaN(parseFloat(row.month_net))) {
      return parseFloat(row.month_net);
    }
    if (row.net_salary != null && !Number.isNaN(parseFloat(row.net_salary))) {
      return parseFloat(row.net_salary);
    }
  }
  if (row.net_salary != null && !Number.isNaN(parseFloat(row.net_salary)) && parseFloat(row.net_salary) > 0) {
    return parseFloat(row.net_salary);
  }
  return computeMonthNetFromParts(row);
}

/** Cash due for clearance: month net + previous salary + company owes + advance paid with salary. */
export function resolveTotalPayable(row = {}) {
  const snap = row.clearance_snapshot;
  if (row.status === 'PAID' && snap?.total_payable != null && !Number.isNaN(parseFloat(snap.total_payable))) {
    return parseFloat(snap.total_payable);
  }
  if (row.status === 'PAID' && row.total_payable != null && !Number.isNaN(parseFloat(row.total_payable))) {
    return parseFloat(row.total_payable);
  }
  return calcTotalPayable({
    monthNet: resolveMonthNetPay(row),
    previousBalance: parseFloat(row.previous_balance ?? snap?.previous_balance ?? 0),
    advanceWithSalary: parseFloat(row.advance_with_salary ?? snap?.advance_with_salary ?? 0),
    ledgerPayableCredit: parseFloat(row.ledger_payable_credit ?? snap?.ledger_payable_credit ?? 0),
  });
}

/** Ledger/advance actually recovered from this month's salary (capped by earned net). */
export function resolveSalaryAdvanceApplied(row = {}) {
  const snap = row.clearance_snapshot;
  if (row.status === 'PAID' && snap) {
    if (snap.deduct_owed_amount === false && snap.deduct_advance_amount !== true) return 0;
    const settled = resolveClearanceLedgerRecoveryTotal(snap);
    if (settled > 0.009) return settled;
    if (snap.deduct_advance_amount === false && snap.deduct_owed_amount === false) return 0;
  }
  const gross = resolveMonthGrossEarned(row);
  const ledgerRecovery = parseFloat(
    row.advance_deduction ?? row.employee_ledger_balance ?? row.ledger_receivable ?? 0
  );
  return Math.min(Math.max(0, ledgerRecovery), gross || ledgerRecovery);
}

/** Total advance/opening credits posted to employee ledger at clearance (from snapshot). */
export function resolveClearanceLedgerRecoveryTotal(snap = {}) {
  if (!snap || typeof snap !== 'object') return 0;
  const settled = parseFloat(snap.advance_settled_on_ledger ?? 0);
  const openingRec = parseFloat(snap.opening_balance_recovered ?? 0);
  const sum = Math.round((settled + openingRec) * 100) / 100;
  if (sum > 0.009) return sum;
  const fallback = parseFloat(snap.advance_this_month ?? 0);
  return fallback > 0.009 ? fallback : 0;
}

/** Signed ledger balance immediately before this clearance (+ employee owes / − company owes). */
export function resolveLedgerBalanceBeforeClearance(row = {}) {
  const snap = row.clearance_snapshot;
  const raw = row.employee_ledger_closing_before
    ?? snap?.employee_ledger_closing_before
    ?? snap?.employee_ledger_closing
    ?? row.employee_ledger_closing;
  if (raw != null && raw !== '' && !Number.isNaN(parseFloat(raw))) {
    const opening = parseFloat(row.employee_opening_balance ?? row.employee?.opening_balance ?? 0);
    return resolveEmployeeReceivableBalance(raw, opening);
  }
  return resolveSignedLedgerBalance(row);
}

/** Employee account balance after this clearance (+ owes / − company owes). */
export function resolveLedgerBalanceAfterClearance(row = {}) {
  const snap = row.clearance_snapshot;
  if (row.status === 'PAID' && snap) {
    const before = resolveLedgerBalanceBeforeClearance(row);
    const recovery = resolveClearanceLedgerRecoveryTotal(snap);
    const payable = parseFloat(
      snap.ledger_payable_settled != null
        ? snap.ledger_payable_settled
        : (snap.deduct_owed_amount === false ? 0 : (snap.ledger_payable_credit ?? row.ledger_payable_credit ?? 0))
    );
    const advWith = parseFloat(row.advance_with_salary ?? snap.advance_with_salary ?? 0);
    const underpaid = parseFloat(snap.salary_underpaid_carry ?? 0);
    const hasLedgerActivity =
      recovery > 0.009
      || payable > 0.009
      || advWith > 0.009
      || underpaid > 0.009
      || snap.employee_ledger_closing_before != null
      || snap.employee_ledger_closing != null;

    if (hasLedgerActivity) {
      let after = before;
      if (recovery > 0.009) after -= recovery;
      if (payable > 0.009) after += payable;
      if (advWith > 0.009) after += advWith;
      if (underpaid > 0.009) after -= underpaid;
      return Math.round(after * 100) / 100;
    }

    const afterRaw = row.employee_ledger_closing_after ?? snap.employee_ledger_closing_after;
    if (afterRaw != null && afterRaw !== '' && !Number.isNaN(parseFloat(afterRaw))) {
      const opening = parseFloat(row.employee_opening_balance ?? row.employee?.opening_balance ?? 0);
      return resolveEmployeeReceivableBalance(afterRaw, opening);
    }
  }
  return previewEmployeeLedgerAfterClearance({
    signedClosing: resolveSignedLedgerBalance(row),
    advanceAppliedThisMonth: resolveSalaryAdvanceApplied(row),
    advanceWithSalary: parseFloat(row.advance_with_salary ?? snap?.advance_with_salary ?? 0),
    ledgerPayableCredit: parseFloat(row.ledger_payable_credit ?? snap?.ledger_payable_credit ?? 0),
  });
}

export function parseClearancePayment(body = {}, totalDue = 0) {
  const paymentMethod = body.paymentMethod || body.payment_method || 'CASH';
  const paymentOption = body.payment_option || (body.shift_remaining_to_balance ? 'PARTIAL_SHIFT' : 'FULL');
  const allowPartialShift = paymentOption === 'PARTIAL_SHIFT' || body.shift_remaining_to_balance === true;
  const due = Math.max(0, safeNum(totalDue, 0));
  let cashAmt = 0;
  let bankAmt = 0;

  if (paymentMethod === 'CASH') {
    cashAmt = Math.max(0, safeNum(body.cash_amount ?? body.cashAmt, 0));
    if (!allowPartialShift && due > 0.009 && cashAmt <= 0.009) {
      return { error: 'Enter the cash amount you are paying (or choose Partial / Shift to Balance)' };
    }
  } else if (paymentMethod === 'BANK') {
    bankAmt = Math.max(0, safeNum(body.bank_amount ?? body.bankAmt, 0));
    if (!allowPartialShift && due > 0.009 && bankAmt <= 0.009) {
      return { error: 'Enter the bank amount you are paying (or choose Partial / Shift to Balance)' };
    }
  } else if (paymentMethod === 'PARTIAL') {
    cashAmt = Math.max(0, safeNum(body.cash_amount, 0));
    bankAmt = Math.max(0, safeNum(body.bank_amount, 0));
    if (!allowPartialShift && due > 0.009 && cashAmt + bankAmt <= 0.009) {
      return { error: 'Enter cash and/or bank amounts to pay' };
    }
  } else {
    return { error: 'Invalid payment method' };
  }

  const paidTotal = Math.round((cashAmt + bankAmt) * 100) / 100;
  if (due > 0.009 && paidTotal > due + 0.01) {
    return { error: `Payment (${paidTotal}) cannot exceed total payable (${due})` };
  }

  if (cashAmt > 0.009 && !body.paid_from_account_id) {
    return { error: 'Cash account is required when paying from cash' };
  }
  if (bankAmt > 0.009 && !body.bank_account_id) {
    return { error: 'Bank account is required when paying from bank' };
  }

  const shiftedToBalance = Math.max(0, Math.round((due - paidTotal) * 100) / 100);

  return {
    paymentMethod,
    paymentOption,
    allowPartialShift,
    cashAmt,
    bankAmt,
    paidTotal,
    shiftedToBalance,
    totalDue: due,
    paid_from_account_id: body.paid_from_account_id ? parseInt(body.paid_from_account_id, 10) : null,
    bank_account_id: body.bank_account_id ? parseInt(body.bank_account_id, 10) : null,
    payment_reference: body.payment_reference || null,
  };
}

/** Stored in payroll.notes at clearance — preserves receipt totals after prev month is marked PAID */
export const CLEARANCE_SNAPSHOT_PREFIX = '__HR_CLR__';
/** Prefix on employee_advances.reason for advances paid at salary clearance (removed on undo) */
export const CLEARANCE_ADVANCE_REASON_PREFIX = '__CLR_ADV__';

export function toLocalDateKey(value) {
  if (!value) return null;
  const dt = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(dt.getTime())) return null;
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const day = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function payrollLedgerBillNo(payrollId) {
  return `PAYROLL-${payrollId}`;
}

export function payrollLedgerReversalBillNo(payrollId) {
  return `${payrollLedgerBillNo(payrollId)}-REV`;
}

export function encodeClearanceSnapshot(snapshot) {
  return `${CLEARANCE_SNAPSHOT_PREFIX}${JSON.stringify(snapshot)}`;
}

/** Recover key fields when notes were truncated (legacy VARCHAR(191) limit). */
export function parseLooseClearanceFields(jsonFragment) {
  if (!jsonFragment || typeof jsonFragment !== 'string') return null;
  const out = {};
  const pickNum = (key) => {
    const m = jsonFragment.match(new RegExp(`"${key}"\\s*:\\s*(-?[\\d.]+)`));
    return m ? parseFloat(m[1]) : undefined;
  };
  const pickStr = (key) => {
    const m = jsonFragment.match(new RegExp(`"${key}"\\s*:\\s*"([^"]*)"`));
    return m ? m[1] : undefined;
  };
  for (const key of [
    'total_payable', 'advance_with_salary', 'previous_balance', 'month_net',
    'month_gross_earned', 'bonus', 'other_deduction', 'advance_this_month',
  ]) {
    const v = pickNum(key);
    if (v !== undefined) out[key] = v;
  }
  for (const key of [
    'advance_with_salary_date', 'cleared_at', 'payment_method', 'ledger_bill_no',
  ]) {
    const v = pickStr(key);
    if (v !== undefined) out[key] = v;
  }
  const prevMonth = pickNum('prev_month');
  if (prevMonth !== undefined) out.prev_month = prevMonth;
  const prevYear = pickNum('prev_year');
  if (prevYear !== undefined) out.prev_year = prevYear;
  const clrAdvId = pickNum('clearance_advance_id');
  if (clrAdvId !== undefined) out.clearance_advance_id = clrAdvId;
  return Object.keys(out).length > 0 ? out : null;
}

export function parseClearanceSnapshot(notes) {
  if (!notes || typeof notes !== 'string') {
    return null;
  }
  const idx = notes.indexOf(CLEARANCE_SNAPSHOT_PREFIX);
  if (idx === -1) {
    return null;
  }
  const json = notes.slice(idx + CLEARANCE_SNAPSHOT_PREFIX.length);
  try {
    return JSON.parse(json);
  } catch {
    return parseLooseClearanceFields(json);
  }
}

export function enrichPayrollWithSnapshot(row, snapshot = null) {
  if (!snapshot) return row;
  const monthNet = parseFloat(snapshot.month_net ?? row.net_salary ?? 0);
  const previousBalance = parseFloat(snapshot.previous_balance ?? 0);
  const daysPresent = snapshot.days_present ?? snapshot.present_days ?? row.days_present;
  const absentsTaken = snapshot.absent_days ?? snapshot.absents_taken ?? row.absent_days ?? row.absents_taken;
  return {
    ...row,
    days_present: parseFloat(daysPresent ?? 0),
    leaves_taken: parseFloat(snapshot.leaves_taken ?? snapshot.leave_days ?? row.leaves_taken ?? 0),
    absents_taken: parseFloat(absentsTaken ?? 0),
    half_days: snapshot.half_days ?? row.half_days ?? 0,
    present_days: snapshot.present_days ?? daysPresent,
    leave_days: snapshot.leave_days ?? row.leave_days,
    absent_days: snapshot.absent_days ?? absentsTaken,
    paid_days: snapshot.paid_days,
    daily_rate: snapshot.daily_rate,
    previous_balance: previousBalance,
    previous_balance_paid: previousBalance,
    month_net: monthNet,
    month_gross_earned: snapshot.month_gross_earned != null
      ? parseFloat(snapshot.month_gross_earned)
      : undefined,
    total_payable: parseFloat(snapshot.total_payable ?? calcTotalPayable({
      monthNet,
      previousBalance,
      advanceWithSalary: snapshot.advance_with_salary ?? 0,
    })),
    advance_this_month: parseFloat(snapshot.advance_this_month ?? row.advance_this_month ?? 0),
    advance_with_salary: snapshot.advance_with_salary != null
      ? parseFloat(snapshot.advance_with_salary)
      : row.advance_with_salary,
    clearance_advance_id: snapshot.clearance_advance_id ?? null,
    payment_method: snapshot.payment_method,
    cash_amount: snapshot.cash_amount,
    bank_amount: snapshot.bank_amount,
    cash_account_id: snapshot.cash_account_id,
    bank_account_id: snapshot.bank_account_id,
    deduction_reason: snapshot.deduction_reason,
    advance_reason: snapshot.advance_reason,
    advance_with_salary_date: snapshot.advance_with_salary_date ?? snapshot.cleared_at ?? null,
    deducted_advances: Array.isArray(snapshot.deducted_advances) ? snapshot.deducted_advances : [],
    payment_reference: snapshot.payment_reference,
    cleared_at: snapshot.cleared_at ?? row.payment_date,
    prev_month: snapshot.prev_month ?? row.prev_month ?? null,
    prev_year: snapshot.prev_year ?? row.prev_year ?? null,
    bonus: parseFloat(snapshot.bonus ?? row.bonus ?? 0),
    other_deduction: parseFloat(snapshot.other_deduction ?? row.other_deduction ?? 0),
  };
}

export function payrollAsOfDate(month, year) {
  const now = new Date();
  if (now.getFullYear() === year && now.getMonth() + 1 === month) {
    return now;
  }
  return new Date(year, month, 0);
}

export function buildPayrollCalcInput(body, month, year) {
  const m = parseInt(month, 10);
  const y = parseInt(year, 10);
  return {
    basic_salary: body.basic_salary,
    total_days: body.total_days,
    salary_divisor_days: getDaysInMonth(m, y),
    days_present: body.days_present,
    leaves_taken: body.leaves_taken,
    absents_taken: body.absents_taken,
    absent_days: body.absent_days,
    allowed_leaves: body.allowed_leaves,
    allowed_absents: body.allowed_absents,
    advance_deduction: body.advance_deduction,
    bonus: body.bonus,
    other_deduction: body.other_deduction,
  };
}

export function getMonthDayMeta(month, year) {
  const daysInMonth = getDaysInMonth(month, year);
  const weekdayLabels = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
  const days = [];

  for (let day = 1; day <= daysInMonth; day++) {
    const d = new Date(year, month - 1, day);
    const weekday = d.getDay();
    days.push({
      day,
      weekday,
      weekdayLabel: weekdayLabels[weekday],
      isSunday: weekday === 0,
      isSaturday: weekday === 6,
      dateKey: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    });
  }

  return { daysInMonth, days };
}

/** Summarize attendance counts for UI (monthly sheet / summary) */
export function summarizeAttendanceMonth(records = [], daysInMonth, month, year, joinDate = null, asOfDate = new Date()) {
  const byDate = {};
  for (const r of records) {
    const key = toDateKey(r.att_date);
    if (key) byDate[key] = r.status;
  }

  const counts = {
    present: 0,
    absent: 0,
    half_day: 0,
    leave: 0,
    holiday: 0,
    unmarked: 0,
    working_days: 0,
    saved: records.length,
  };

  const join = joinDate ? new Date(joinDate) : null;
  if (join) join.setHours(0, 0, 0, 0);
  const lastDay = getPayrollPeriodEndDay(month, year, asOfDate);

  for (let day = 1; day <= lastDay; day++) {
    const d = new Date(year, month - 1, day);
    d.setHours(0, 0, 0, 0);
    if (join && d < join) continue;

    counts.working_days += 1;
    const key = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const status = byDate[key];

    switch (status) {
      case 'PRESENT': counts.present += 1; break;
      case 'ABSENT': counts.absent += 1; break;
      case 'HALF_DAY': counts.half_day += 1; break;
      case 'LEAVE': counts.leave += 1; break;
      case 'HOLIDAY': counts.holiday += 1; break;
      default: counts.unmarked += 1; break;
    }
  }

  return counts;
}

/** Client-side summary from grid cells (includes pending edits) */
export function summarizeGridMonth({ daysInMonth, month, year, joinDate, getStatusForDay, asOfDate = new Date() }) {
  const counts = {
    present: 0,
    absent: 0,
    half_day: 0,
    leave: 0,
    holiday: 0,
    unmarked: 0,
    working_days: 0,
  };

  const join = joinDate ? new Date(joinDate) : null;
  if (join) join.setHours(0, 0, 0, 0);
  const lastDay = getPayrollPeriodEndDay(month, year, asOfDate);

  for (let day = 1; day <= lastDay; day++) {
    const d = new Date(year, month - 1, day);
    d.setHours(0, 0, 0, 0);
    if (join && d < join) continue;

    counts.working_days += 1;
    const status = getStatusForDay(day);

    switch (status) {
      case 'PRESENT': counts.present += 1; break;
      case 'ABSENT': counts.absent += 1; break;
      case 'HALF_DAY': counts.half_day += 1; break;
      case 'LEAVE': counts.leave += 1; break;
      case 'HOLIDAY': counts.holiday += 1; break;
      default: counts.unmarked += 1; break;
    }
  }

  return counts;
}

/**
 * Day-based salary calculation.
 * Daily rate = basic_salary / days in calendar month.
 * Paid days = present (incl. 0.5 per half-day) + allowed leaves + allowed full absents.
 * Excess leave/absent days are not paid (omitted from paid days) — not deducted again as Att Ded.
 * Net = (paid days × daily rate) + bonus − other deductions − advances/ledger recovery.
 */
export function calcPayroll({
  basic_salary,
  total_days,
  salary_divisor_days,
  days_present,
  leaves_taken,
  absents_taken,
  absent_days,
  allowed_leaves,
  allowed_absents = 0,
  advance_deduction = 0,
  bonus = 0,
  other_deduction = 0,
}) {
  const salary = parseFloat(basic_salary) || 0;
  const periodDays = Math.max(0, parseInt(total_days, 10) || 0);
  const divisor = Math.max(1, parseInt(salary_divisor_days, 10) || periodDays || 30);
  const allowedLeave = parseFloat(allowed_leaves) || 0;
  const allowedAbsent = parseFloat(allowed_absents) || 0;

  const advDeduction = parseFloat(advance_deduction) || 0;
  const bonusAmt = parseFloat(bonus) || 0;
  const othDeduction = parseFloat(other_deduction) || 0;

  if (periodDays === 0) {
    return {
      days_present: 0,
      leaves_taken: 0,
      absents_taken: 0,
      excess_leaves: 0,
      excess_absents: 0,
      deduction_per_day: 0,
      total_deduction: 0,
      paid_days: 0,
      advance_deduction: advDeduction,
      bonus: bonusAmt,
      other_deduction: othDeduction,
      gross_earned: 0,
      net_salary: Math.max(0, Math.round((bonusAmt - advDeduction - othDeduction) * 100) / 100),
    };
  }

  let present = 0;
  let leaves = 0;
  let absents = 0;

  const hasPresent = days_present !== undefined && days_present !== null && !Number.isNaN(parseFloat(days_present));
  const hasLeaves = leaves_taken !== undefined && leaves_taken !== null && !Number.isNaN(parseFloat(leaves_taken));
  const hasAbsents = absents_taken !== undefined && absents_taken !== null && !Number.isNaN(parseFloat(absents_taken));

  if (hasPresent) present = Math.min(periodDays, Math.max(0, parseFloat(days_present)));
  if (hasLeaves) leaves = Math.min(periodDays, Math.max(0, parseFloat(leaves_taken)));
  if (hasAbsents) absents = Math.min(periodDays, Math.max(0, parseFloat(absents_taken)));

  const fullAbsentDays = absent_days !== undefined && absent_days !== null && !Number.isNaN(parseFloat(absent_days))
    ? Math.max(0, parseFloat(absent_days))
    : absents;

  const paidLeaveDays = Math.min(leaves, allowedLeave);
  const paidAbsentDays = Math.min(fullAbsentDays, allowedAbsent);
  const paidDays = Math.min(
    periodDays,
    Math.round((present + paidLeaveDays + paidAbsentDays) * 100) / 100
  );

  const excessLeaves = Math.max(0, Math.round((leaves - allowedLeave) * 10) / 10);
  const excessAbsents = Math.max(0, Math.round((fullAbsentDays - allowedAbsent) * 10) / 10);

  const perDay = salary / divisor;
  const earned = paidDays * perDay;
  // Unpaid excess leave/absent days are already reflected in paidDays (lower than full month).
  const totalDeduction = 0;
  const grossEarned = Math.round((earned + bonusAmt - othDeduction) * 100) / 100;
  const net = Math.max(0, Math.round((grossEarned - totalDeduction - advDeduction) * 100) / 100);

  return {
    days_present: present,
    leaves_taken: leaves,
    absents_taken: absents,
    excess_leaves: excessLeaves,
    excess_absents: excessAbsents,
    deduction_per_day: Math.round(perDay * 100) / 100,
    total_deduction: Math.round(totalDeduction * 100) / 100,
    paid_days: paidDays,
    advance_deduction: advDeduction,
    bonus: bonusAmt,
    other_deduction: othDeduction,
    gross_earned: grossEarned,
    net_salary: net,
  };
}

export function previewPayrollFromAttendance({
  basic_salary,
  month,
  year,
  attendanceRecords,
  joinDate,
  allowed_leaves,
  allowed_absents = 0,
  advance_deduction = 0,
  bonus = 0,
  other_deduction = 0,
}) {
  const agg = aggregateAttendanceForPayroll({
    month,
    year,
    attendanceRecords,
    joinDate,
  });

  const calendarDays = getDaysInMonth(month, year);

  return {
    ...agg,
    ...calcPayroll({
      basic_salary,
      total_days: agg.total_days,
      salary_divisor_days: calendarDays,
      days_present: agg.days_present,
      leaves_taken: agg.leaves_taken,
      absents_taken: agg.absents_taken,
      absent_days: agg.absent_days,
      allowed_leaves,
      allowed_absents,
      advance_deduction,
      bonus,
      other_deduction,
    }),
  };
}
