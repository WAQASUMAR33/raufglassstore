'use client';

import {
  Dialog, DialogContent, DialogActions, Button, Box, Typography, Stack, CircularProgress, IconButton,
} from '@mui/material';
import { Close, CheckCircle } from '@mui/icons-material';
import SalaryClearanceSummaryCard from './SalaryClearanceSummaryCard';
import SalaryClearanceAdjustments from './SalaryClearanceAdjustments';
import SalaryClearancePaymentSection from './SalaryClearancePaymentSection';

export default function SalaryClearanceDialog({
  open,
  onClose,
  payroll,
  periodLabel,
  tabMonth,
  tabYear,
  clearancePreview,
  clearForm,
  setClearForm,
  clearingId,
  onConfirm,
  fmtAmt,
  cashAccountsList,
  bankAccountsList,
  onFillFullAmount,
  onToggleCurrentSalary,
  onToggleDeductAdvance,
  onToggleDeductOwed,
  onChangePaymentOption,
}) {
  const emp = payroll?.employee;
  const due = Math.max(0, parseFloat(clearancePreview?.grandTotal || 0));
  const payingNow = Math.round(((parseFloat(clearForm?.cash_amount || 0) || 0) + (parseFloat(clearForm?.bank_amount || 0) || 0)) * 100) / 100;
  const shiftedAmt = Math.max(0, Math.round((due - Math.min(payingNow, due)) * 100) / 100);
  const isPartialShift = clearForm?.payment_option === 'PARTIAL_SHIFT' || (due > 0.009 && shiftedAmt > 0.009);

  let confirmLabel = 'Pay now';
  if (due > 0.009 && isPartialShift && shiftedAmt > 0.009) {
    if (payingNow > 0.009) {
      confirmLabel = `Pay ${fmtAmt(payingNow)} & Shift ${fmtAmt(shiftedAmt)} to Balance`;
    } else {
      confirmLabel = `Shift ${fmtAmt(shiftedAmt)} to Employee Balance`;
    }
  } else if (due <= 0.009) {
    confirmLabel = 'Confirm clearance';
  }

  return (
    <Dialog
      open={open}
      onClose={() => !clearingId && onClose()}
      maxWidth="sm"
      fullWidth
      PaperProps={{ sx: { borderRadius: '20px', overflow: 'hidden', maxHeight: '92vh' } }}
    >
      <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ px: 2.5, pt: 2, pb: 0.5 }}>
        <Box>
          <Typography sx={{ fontWeight: 800, fontSize: '1.05rem', color: '#0f172a' }}>Pay salary</Typography>
          {emp?.emp_name && (
            <Typography sx={{ fontSize: '0.8125rem', color: '#64748b' }}>{emp.emp_name}</Typography>
          )}
        </Box>
        <IconButton onClick={onClose} disabled={!!clearingId} size="small" aria-label="Close">
          <Close fontSize="small" />
        </IconButton>
      </Stack>

      <DialogContent sx={{ px: 2.5, py: 1.5 }}>
        {payroll && clearancePreview ? (
          <Stack spacing={1.5}>
            <SalaryClearanceSummaryCard
              clearancePreview={clearancePreview}
              clearForm={clearForm}
              fmtAmt={fmtAmt}
              employeeName={emp?.emp_name || 'Employee'}
              periodLabel={periodLabel}
              payroll={payroll}
              month={payroll.month ?? tabMonth}
              year={payroll.year ?? tabYear}
              onToggleCurrentSalary={onToggleCurrentSalary}
              onToggleDeductAdvance={onToggleDeductAdvance}
              onToggleDeductOwed={onToggleDeductOwed}
            />
            <SalaryClearanceAdjustments clearForm={clearForm} setClearForm={setClearForm} />
            <SalaryClearancePaymentSection
              clearForm={clearForm}
              setClearForm={setClearForm}
              grandTotal={clearancePreview.grandTotal}
              ledgerAfterClearance={clearancePreview.ledgerAfterClearance}
              fmtAmt={fmtAmt}
              cashAccountsList={cashAccountsList}
              bankAccountsList={bankAccountsList}
              onFillFullAmount={onFillFullAmount}
              onChangePaymentOption={onChangePaymentOption}
            />
          </Stack>
        ) : (
          <Box sx={{ py: 8, display: 'flex', justifyContent: 'center' }}>
            <CircularProgress size={28} />
          </Box>
        )}
      </DialogContent>

      <DialogActions sx={{ px: 2.5, pb: 2.5, pt: 0, flexDirection: 'column', gap: 1 }}>
        <Button
          variant="contained"
          fullWidth
          disabled={!!clearingId || !payroll}
          onClick={() => payroll && onConfirm(payroll)}
          startIcon={clearingId ? <CircularProgress size={18} color="inherit" /> : <CheckCircle />}
          sx={{
            py: 1.35,
            bgcolor: '#059669',
            fontWeight: 800,
            textTransform: 'none',
            borderRadius: '14px',
            fontSize: '0.95rem',
            boxShadow: '0 4px 16px rgba(5,150,105,0.3)',
            '&:hover': { bgcolor: '#047857' },
          }}
        >
          {clearingId ? 'Please wait…' : confirmLabel}
        </Button>
        <Button onClick={onClose} disabled={!!clearingId} fullWidth sx={{ textTransform: 'none', color: '#94a3b8' }}>
          Cancel
        </Button>
      </DialogActions>
    </Dialog>
  );
}
