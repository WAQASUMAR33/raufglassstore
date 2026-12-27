'use client';

import { Box, Typography, Stack, Divider, Checkbox } from '@mui/material';
import { buildEmployeeMonthBreakdown } from '../../lib/hr-payroll-month-breakdown';
import { plainAccountHeadline } from '../../lib/hr-clearance-plain-summary';

function AttBadge({ label, value, color }) {
  return (
    <Box sx={{ textAlign: 'center', minWidth: 56 }}>
      <Typography sx={{ fontSize: '1.125rem', fontWeight: 900, color, lineHeight: 1.1 }}>{value}</Typography>
      <Typography sx={{ fontSize: '0.65rem', fontWeight: 700, color: '#94a3b8', mt: 0.35, textTransform: 'uppercase' }}>
        {label}
      </Typography>
    </Box>
  );
}

function Line({ label, amount, fmtAmt, kind, note }) {
  const isSubtotal = kind === 'subtotal';
  const isInfo = kind === 'info';
  const color = kind === 'sub' ? '#b91c1c' : kind === 'add' ? '#15803d' : isSubtotal ? '#0d9488' : '#334155';
  const prefix = kind === 'sub' ? '− ' : kind === 'add' ? '+ ' : '';
  const showAmt = !isInfo;

  return (
    <Box sx={{ py: isSubtotal ? 1 : 0.65 }}>
      <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={2}>
        <Box sx={{ minWidth: 0 }}>
          <Typography
            sx={{
              fontSize: isSubtotal ? '0.9375rem' : '0.8125rem',
              fontWeight: isSubtotal ? 800 : 500,
              color: isSubtotal ? '#0f172a' : '#64748b',
            }}
          >
            {label}
          </Typography>
          {note && (
            <Typography sx={{ fontSize: '0.7rem', color: '#94a3b8', mt: 0.25, lineHeight: 1.35 }}>{note}</Typography>
          )}
        </Box>
        {showAmt && (
          <Typography
            sx={{
              fontWeight: isSubtotal ? 900 : 700,
              fontSize: isSubtotal ? '1rem' : '0.8125rem',
              color,
              fontFamily: 'ui-monospace, monospace',
              flexShrink: 0,
            }}
          >
            {prefix}{fmtAmt(Math.abs(parseFloat(amount || 0)))}
          </Typography>
        )}
        {isInfo && (
          <Typography sx={{ fontWeight: 700, fontSize: '0.8125rem', color: '#334155', fontFamily: 'ui-monospace, monospace' }}>
            {fmtAmt(amount)}
          </Typography>
        )}
      </Stack>
    </Box>
  );
}

function CheckboxLine({
  label,
  subtitle,
  amount,
  fmtAmt,
  checked,
  disabled = false,
  tone = 'deduct', // 'salary' | 'deduct' | 'credit'
  prefix = '',
  onToggle,
}) {
  const palette = {
    salary: {
      border: checked ? '#6ee7b7' : '#e2e8f0',
      bg: checked ? '#ecfdf5' : '#f8fafc',
      check: '#059669',
      title: checked ? '#065f46' : '#64748b',
      sub: checked ? '#047857' : '#94a3b8',
      amt: checked ? '#047857' : '#94a3b8',
    },
    deduct: {
      border: checked ? '#fca5a5' : '#e2e8f0',
      bg: checked ? '#fef2f2' : '#f8fafc',
      check: '#dc2626',
      title: checked ? '#991b1b' : '#475569',
      sub: checked ? '#b91c1c' : '#94a3b8',
      amt: checked ? '#b91c1c' : '#94a3b8',
    },
    credit: {
      border: checked ? '#93c5fd' : '#e2e8f0',
      bg: checked ? '#eff6ff' : '#f8fafc',
      check: '#2563eb',
      title: checked ? '#1e40af' : '#475569',
      sub: checked ? '#1d4ed8' : '#94a3b8',
      amt: checked ? '#1d4ed8' : '#94a3b8',
    },
  }[tone];

  return (
    <Box
      onClick={() => !disabled && typeof onToggle === 'function' && onToggle(!checked)}
      sx={{
        py: 0.75,
        px: 1.25,
        borderRadius: '10px',
        border: '1px solid',
        borderColor: disabled ? '#eef2f6' : palette.border,
        bgcolor: disabled ? '#fafbfd' : palette.bg,
        cursor: disabled ? 'default' : 'pointer',
        opacity: disabled ? 0.72 : 1,
        transition: 'all 0.15s',
      }}
    >
      <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
        <Stack direction="row" alignItems="center" spacing={0.75} sx={{ minWidth: 0 }}>
          <Checkbox
            size="small"
            checked={Boolean(checked)}
            disabled={disabled}
            onChange={(e) => {
              e.stopPropagation();
              if (!disabled && typeof onToggle === 'function') onToggle(e.target.checked);
            }}
            onClick={(e) => e.stopPropagation()}
            sx={{ p: 0.25, color: '#94a3b8', '&.Mui-checked': { color: palette.check } }}
          />
          <Box sx={{ minWidth: 0 }}>
            <Typography sx={{ fontSize: '0.8125rem', fontWeight: 700, color: disabled ? '#64748b' : palette.title }}>
              {label}
            </Typography>
            {subtitle && (
              <Typography sx={{ fontSize: '0.69rem', color: disabled ? '#94a3b8' : palette.sub, lineHeight: 1.25 }}>
                {subtitle}
              </Typography>
            )}
          </Box>
        </Stack>
        <Typography
          sx={{
            fontWeight: 800,
            fontSize: '0.85rem',
            color: disabled ? '#94a3b8' : palette.amt,
            textDecoration: !disabled && !checked && parseFloat(amount || 0) > 0.009 ? 'line-through' : 'none',
            fontFamily: 'ui-monospace, monospace',
            flexShrink: 0,
          }}
        >
          {parseFloat(amount || 0) > 0.009 ? `${prefix}${fmtAmt(Math.abs(parseFloat(amount || 0)))}` : fmtAmt(0)}
        </Typography>
      </Stack>
    </Box>
  );
}

function Section({ title, children }) {
  return (
    <Box sx={{ mb: 1.5 }}>
      <Typography
        sx={{
          fontSize: '0.68rem',
          fontWeight: 800,
          color: '#94a3b8',
          letterSpacing: '0.08em',
          mb: 0.75,
        }}
      >
        {title}
      </Typography>
      {children}
    </Box>
  );
}

export default function EmployeeSalaryMonthBreakdown({
  payroll,
  preview,
  clearForm,
  month,
  year,
  fmtAmt,
  periodLabel,
  compact = false,
  onToggleCurrentSalary = null,
  onToggleDeductAdvance = null,
  onToggleDeductOwed = null,
}) {
  const data = buildEmployeeMonthBreakdown(payroll, preview, clearForm, month, year);
  if (!data) {
    return (
      <Typography sx={{ fontSize: '0.875rem', color: '#64748b', py: 4, textAlign: 'center' }}>
        Select an employee to see this month&apos;s salary.
      </Typography>
    );
  }

  const name = payroll.employee?.emp_name || 'Employee';
  const role = payroll.employee?.designation;
  const { attendance, moneyLines, accountLines, total } = data;
  const afterAcct = plainAccountHeadline(data.afterPayment, fmtAmt);
  const interactiveMode = compact && (
    typeof onToggleCurrentSalary === 'function'
    || typeof onToggleDeductAdvance === 'function'
    || typeof onToggleDeductOwed === 'function'
  );

  const otherAccountLines = accountLines.filter(
    (l) => l.id !== 'advance' && l.id !== 'owe' && l.id !== 'company_owes'
  );

  return (
    <Stack spacing={compact ? 1.25 : 2}>
      {!compact && (
        <Box>
          <Typography sx={{ fontWeight: 900, fontSize: '1.125rem', color: '#0f172a' }}>{name}</Typography>
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mt: 0.35 }}>
            {periodLabel && (
              <Typography sx={{ fontSize: '0.8125rem', color: '#64748b' }}>{periodLabel}</Typography>
            )}
            {role && (
              <Typography sx={{ fontSize: '0.8125rem', color: '#94a3b8' }}>· {role}</Typography>
            )}
          </Stack>
        </Box>
      )}

      {compact ? (
        <Box
          sx={{
            py: 1,
            px: 1.5,
            borderRadius: '10px',
            bgcolor: '#f8fafc',
            border: '1px solid #e8edf4',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 1,
          }}
        >
          <Typography sx={{ fontSize: '0.75rem', fontWeight: 700, color: '#475569' }}>
            Period: <Box component="span" sx={{ fontWeight: 800, color: '#0f172a' }}>{attendance.monthDays} Days</Box>
          </Typography>
          <Stack direction="row" spacing={0.75}>
            <Box sx={{ px: 1, py: 0.25, borderRadius: '6px', bgcolor: '#dcfce7', color: '#15803d', fontSize: '0.72rem', fontWeight: 800 }}>
              {attendance.present} Worked
            </Box>
            {parseFloat(attendance.leave || 0) > 0 && (
              <Box sx={{ px: 1, py: 0.25, borderRadius: '6px', bgcolor: '#ffedd5', color: '#c2410c', fontSize: '0.72rem', fontWeight: 800 }}>
                {attendance.leave} Leave
              </Box>
            )}
          </Stack>
        </Box>
      ) : (
        <Box
          sx={{
            p: 1.75,
            borderRadius: '14px',
            bgcolor: '#f8fafc',
            border: '1px solid #e8edf4',
          }}
        >
          <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#64748b', letterSpacing: '0.06em', mb: 1.25 }}>
            DAYS BREAKDOWN · {attendance.monthDays} total days
          </Typography>
          <Stack direction="row" spacing={2} justifyContent="space-around" flexWrap="wrap" useFlexGap>
            <AttBadge label="Worked" value={attendance.present} color="#15803d" />
            <AttBadge label="Leave" value={attendance.leave} color="#ea580c" />
            {parseFloat(attendance.absent || 0) > 0 && <AttBadge label="Absent" value={attendance.absent} color="#dc2626" />}
            {parseFloat(attendance.half || 0) > 0 && <AttBadge label="Half" value={attendance.half} color="#ca8a04" />}
            {attendance.unmarked !== '—' && parseFloat(attendance.unmarked || 0) > 0 && (
              <AttBadge label="Not marked" value={attendance.unmarked} color="#64748b" />
            )}
          </Stack>
          {attendance.hint && (
            <Typography sx={{ fontSize: '0.75rem', color: '#b45309', fontWeight: 600, mt: 1.25, lineHeight: 1.45 }}>
              {attendance.hint}
            </Typography>
          )}
        </Box>
      )}

      <Box sx={{ px: 0.5 }}>
        <Section title="SALARY THIS MONTH">
          <Stack spacing={interactiveMode ? 0.75 : 0} divider={!interactiveMode ? <Divider flexItem sx={{ borderColor: '#f1f5f9' }} /> : null}>
            {moneyLines.map((line) => {
              if (line.id === 'earned' && interactiveMode && typeof onToggleCurrentSalary === 'function') {
                const checked = Boolean(data.includeCurrentSalary);
                return (
                  <CheckboxLine
                    key="earned-cb"
                    label="Current salary"
                    subtitle={
                      checked
                        ? `${line.note} · Included in this payment`
                        : 'Unchecked: excluded from this payment (Rs 0)'
                    }
                    amount={data.rawGrossEarned}
                    fmtAmt={fmtAmt}
                    checked={checked}
                    disabled={data.rawGrossEarned <= 0.009}
                    tone="salary"
                    onToggle={onToggleCurrentSalary}
                  />
                );
              }
              return <Line key={line.id} {...line} fmtAmt={fmtAmt} />;
            })}
          </Stack>
        </Section>

        {(interactiveMode || accountLines.length > 0) && (
          <Section title="ADVANCE & OWE AMOUNT">
            <Stack spacing={0.75}>
              {interactiveMode && typeof onToggleDeductAdvance === 'function' && (
                <CheckboxLine
                  label="Advance amount"
                  subtitle={
                    data.rawAdvanceAmount <= 0.009
                      ? 'No pending salary advance'
                      : data.deductAdvance
                        ? 'Checked: will be deducted from salary & marked recovered'
                        : 'Unchecked: will NOT be deducted (stays pending)'
                  }
                  amount={data.rawAdvanceAmount}
                  fmtAmt={fmtAmt}
                  checked={data.rawAdvanceAmount > 0.009 && Boolean(data.deductAdvance)}
                  disabled={data.rawAdvanceAmount <= 0.009}
                  tone="deduct"
                  prefix="− "
                  onToggle={onToggleDeductAdvance}
                />
              )}

              {interactiveMode && typeof onToggleDeductOwed === 'function' && (
                data.rawCompanyOwesAmount > 0.009 ? (
                  <CheckboxLine
                    label="Owe amount (Company owes employee)"
                    subtitle={
                      data.deductOwed
                        ? 'Checked: added to this payout (clears employee account balance)'
                        : 'Unchecked: stays in employee account balance'
                    }
                    amount={data.rawCompanyOwesAmount}
                    fmtAmt={fmtAmt}
                    checked={Boolean(data.deductOwed)}
                    tone="credit"
                    prefix="+ "
                    onToggle={onToggleDeductOwed}
                  />
                ) : (
                  <CheckboxLine
                    label="Owe amount (Employee owes you)"
                    subtitle={
                      data.rawOweAmount <= 0.009
                        ? 'No old owed balance'
                        : data.deductOwed
                          ? 'Checked: will be deducted from this salary'
                          : 'Unchecked: will NOT be deducted (stays on employee balance)'
                    }
                    amount={data.rawOweAmount}
                    fmtAmt={fmtAmt}
                    checked={data.rawOweAmount > 0.009 && Boolean(data.deductOwed)}
                    disabled={data.rawOweAmount <= 0.009}
                    tone="deduct"
                    prefix="− "
                    onToggle={onToggleDeductOwed}
                  />
                )
              )}

              {!interactiveMode && accountLines.map((line) => (
                <Line
                  key={line.id}
                  label={line.label}
                  amount={line.amount}
                  fmtAmt={fmtAmt}
                  kind={line.kind}
                />
              ))}

              {interactiveMode && otherAccountLines.map((line) => (
                <Line
                  key={line.id}
                  label={line.label}
                  amount={line.amount}
                  fmtAmt={fmtAmt}
                  kind={line.kind}
                />
              ))}
            </Stack>
          </Section>
        )}

        {!compact && (
          <Box
            sx={{
              mt: 2,
              p: 2,
              borderRadius: '16px',
              bgcolor: '#ecfdf5',
              border: '1px solid #6ee7b7',
            }}
          >
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Typography sx={{ fontWeight: 900, fontSize: '1rem', color: '#065f46' }}>Pay now</Typography>
              <Typography sx={{ fontWeight: 900, fontSize: '1.75rem', color: '#047857', fontFamily: 'ui-monospace, monospace' }}>
                {fmtAmt(total)}
              </Typography>
            </Stack>
            {Math.abs(parseFloat(data.afterPayment ?? 0)) >= 0.01 && (
              <Typography sx={{ fontSize: '0.75rem', color: '#64748b', mt: 1 }}>
                After pay: {afterAcct.title}
                {afterAcct.tone !== 'clear' ? ` · ${afterAcct.amount}` : ''}
              </Typography>
            )}
          </Box>
        )}
      </Box>
    </Stack>
  );
}
