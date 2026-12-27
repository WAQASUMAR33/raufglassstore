'use client';

import {
  Stack, ToggleButton, ToggleButtonGroup, TextField, Autocomplete, Typography, Button, Box,
} from '@mui/material';
import { HR_FIELD_SX } from '../shared/hrUiShared';
import { plainAccountHeadline } from '../../lib/hr-clearance-plain-summary';

const fieldSx = { ...HR_FIELD_SX, width: '100%' };

const toggleSx = {
  '& .MuiToggleButton-root': {
    textTransform: 'none',
    fontWeight: 700,
    py: 1.0,
    borderRadius: '12px !important',
    border: '1px solid #e2e8f0 !important',
    mx: 0.25,
    flex: 1,
  },
};

export default function SalaryClearancePaymentSection({
  clearForm,
  setClearForm,
  grandTotal,
  ledgerAfterClearance = 0,
  fmtAmt,
  cashAccountsList,
  bankAccountsList,
  onFillFullAmount,
  onChangePaymentOption,
}) {
  const due = Math.max(0, parseFloat(grandTotal || 0));
  const cash = parseFloat(clearForm.cash_amount || 0) || 0;
  const bank = parseFloat(clearForm.bank_amount || 0) || 0;
  const paying = Math.round((cash + bank) * 100) / 100;
  const paymentOption = clearForm.payment_option || 'FULL';
  const isPartialShift = paymentOption === 'PARTIAL_SHIFT';
  const shiftedToBalance = Math.max(0, Math.round((due - Math.min(paying, due)) * 100) / 100);
  const afterHeadline = plainAccountHeadline(ledgerAfterClearance, fmtAmt);

  const selectedCashAcc = cashAccountsList.find((a) => String(a.cus_id) === clearForm.paid_from_account_id);
  const selectedBankAcc = bankAccountsList.find((a) => String(a.cus_id) === clearForm.bank_account_id);

  return (
    <Stack spacing={1.25}>
      <Box sx={{ p: 1.25, px: 2, borderRadius: '12px', bgcolor: '#ecfdf5', border: '1px solid #a7f3d0' }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
          <Box>
            <Typography sx={{ fontSize: '0.65rem', fontWeight: 800, color: '#065f46', letterSpacing: '0.06em' }}>
              TOTAL AMOUNT DUE
            </Typography>
            <Typography sx={{ fontWeight: 900, fontSize: '1.25rem', color: '#047857' }}>{fmtAmt(due)}</Typography>
          </Box>
          {due > 0 && (
            <Stack direction="row" spacing={0.75}>
              {isPartialShift && (
                <Button
                  size="small"
                  variant="outlined"
                  onClick={() => setClearForm((f) => ({ ...f, cash_amount: '0', bank_amount: '0' }))}
                  sx={{ textTransform: 'none', fontWeight: 700, borderRadius: '8px', py: 0.25, px: 1.1, borderColor: '#2563eb', color: '#1d4ed8', fontSize: '0.72rem' }}
                >
                  Shift all (Pay 0)
                </Button>
              )}
              {onFillFullAmount && (
                <Button
                  size="small"
                  variant="outlined"
                  onClick={onFillFullAmount}
                  sx={{ textTransform: 'none', fontWeight: 700, borderRadius: '8px', py: 0.25, px: 1.1, borderColor: '#059669', color: '#047857', fontSize: '0.72rem' }}
                >
                  Fill full due
                </Button>
              )}
            </Stack>
          )}
        </Stack>
      </Box>

      {/* Full Payment vs Partial Pay & Shift Remaining to Balance */}
      {due > 0.009 && (
        <Box>
          <Typography sx={{ fontSize: '0.66rem', fontWeight: 800, color: '#64748b', letterSpacing: '0.06em', mb: 0.5 }}>
            PAYMENT OPTION
          </Typography>
          <ToggleButtonGroup
            exclusive
            fullWidth
            size="small"
            value={paymentOption}
            onChange={(_, val) => {
              if (!val) return;
              if (typeof onChangePaymentOption === 'function') {
                onChangePaymentOption(val);
              } else {
                setClearForm((f) => ({ ...f, payment_option: val }));
              }
            }}
            sx={{
              ...toggleSx,
              '& .MuiToggleButton-root.Mui-selected': {
                bgcolor: isPartialShift ? '#eff6ff' : '#ecfdf5',
                color: isPartialShift ? '#1d4ed8' : '#047857',
                borderColor: isPartialShift ? '#60a5fa !important' : '#34d399 !important',
              },
            }}
          >
            <ToggleButton value="FULL">Pay Full Salary</ToggleButton>
            <ToggleButton value="PARTIAL_SHIFT">Partial Pay (Shift Remaining to Balance)</ToggleButton>
          </ToggleButtonGroup>
        </Box>
      )}

      <ToggleButtonGroup
        exclusive
        fullWidth
        size="small"
        value={clearForm.paymentMethod}
        onChange={(_, val) => {
          if (!val) return;
          setClearForm((f) => {
            const defaultAmt = isPartialShift ? '' : (due > 0 ? String(Math.round(due * 100) / 100) : '');
            return {
              ...f,
              paymentMethod: val,
              paid_from_account_id: val === 'BANK' ? '' : f.paid_from_account_id,
              bank_account_id: val === 'CASH' ? '' : f.bank_account_id,
              cash_amount: val === 'BANK' ? '' : (f.cash_amount || defaultAmt),
              bank_amount: val === 'CASH' ? '' : (f.bank_amount || defaultAmt),
            };
          });
        }}
        sx={toggleSx}
      >
        <ToggleButton value="CASH">Cash</ToggleButton>
        <ToggleButton value="BANK">Bank</ToggleButton>
        <ToggleButton value="PARTIAL">Split</ToggleButton>
      </ToggleButtonGroup>

      {(clearForm.paymentMethod === 'CASH' || clearForm.paymentMethod === 'PARTIAL') && (
        <Box>
          <Autocomplete
            options={cashAccountsList}
            getOptionLabel={(o) => `${o.cus_name || ''} (${fmtAmt(o.cus_balance ?? 0)})`}
            isOptionEqualToValue={(a, b) => a?.cus_id === b?.cus_id}
            value={selectedCashAcc || null}
            onChange={(_, val) => setClearForm((f) => ({ ...f, paid_from_account_id: val ? String(val.cus_id) : '' }))}
            renderOption={(props, o) => (
              <li {...props} key={o.cus_id}>
                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ width: '100%' }}>
                  <Typography sx={{ fontSize: '0.8125rem', fontWeight: 600 }}>{o.cus_name}</Typography>
                  <Typography sx={{ fontSize: '0.8125rem', fontWeight: 800, color: parseFloat(o.cus_balance || 0) >= 0 ? '#059669' : '#dc2626' }}>
                    {fmtAmt(o.cus_balance ?? 0)}
                  </Typography>
                </Stack>
              </li>
            )}
            renderInput={(params) => (
              <TextField {...params} label="Cash account" sx={fieldSx} />
            )}
          />
          {selectedCashAcc && (
            <Typography sx={{ fontSize: '0.72rem', color: '#059669', fontWeight: 700, mt: 0.35, px: 0.5 }}>
              Balance: {fmtAmt(selectedCashAcc.cus_balance ?? 0)}
            </Typography>
          )}
        </Box>
      )}

      {(clearForm.paymentMethod === 'BANK' || clearForm.paymentMethod === 'PARTIAL') && (
        <Box>
          <Autocomplete
            options={bankAccountsList}
            getOptionLabel={(o) => `${o.cus_name || ''} (${fmtAmt(o.cus_balance ?? 0)})`}
            isOptionEqualToValue={(a, b) => a?.cus_id === b?.cus_id}
            value={selectedBankAcc || null}
            onChange={(_, val) => setClearForm((f) => ({ ...f, bank_account_id: val ? String(val.cus_id) : '' }))}
            renderOption={(props, o) => (
              <li {...props} key={o.cus_id}>
                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ width: '100%' }}>
                  <Typography sx={{ fontSize: '0.8125rem', fontWeight: 600 }}>{o.cus_name}</Typography>
                  <Typography sx={{ fontSize: '0.8125rem', fontWeight: 800, color: parseFloat(o.cus_balance || 0) >= 0 ? '#059669' : '#dc2626' }}>
                    {fmtAmt(o.cus_balance ?? 0)}
                  </Typography>
                </Stack>
              </li>
            )}
            renderInput={(params) => (
              <TextField {...params} label="Bank account" sx={fieldSx} />
            )}
          />
          {selectedBankAcc && (
            <Typography sx={{ fontSize: '0.72rem', color: '#059669', fontWeight: 700, mt: 0.35, px: 0.5 }}>
              Balance: {fmtAmt(selectedBankAcc.cus_balance ?? 0)}
            </Typography>
          )}
        </Box>
      )}

      {clearForm.paymentMethod === 'CASH' && (
        <TextField
          fullWidth
          label={isPartialShift ? 'Cash amount paying now (0 to shift full)' : 'Cash amount (you pay)'}
          type="number"
          placeholder={isPartialShift ? 'e.g. 10000' : (due > 0 ? String(due) : '0')}
          value={clearForm.cash_amount}
          onChange={(e) => setClearForm((f) => ({ ...f, cash_amount: e.target.value, bank_amount: '' }))}
          sx={fieldSx}
        />
      )}

      {clearForm.paymentMethod === 'BANK' && (
        <TextField
          fullWidth
          label={isPartialShift ? 'Bank amount paying now (0 to shift full)' : 'Bank amount (you pay)'}
          type="number"
          placeholder={isPartialShift ? 'e.g. 10000' : (due > 0 ? String(due) : '0')}
          value={clearForm.bank_amount}
          onChange={(e) => setClearForm((f) => ({ ...f, bank_amount: e.target.value, cash_amount: '' }))}
          sx={fieldSx}
        />
      )}

      {clearForm.paymentMethod === 'PARTIAL' && (
        <Stack direction="row" spacing={1.5}>
          <TextField
            fullWidth
            label="Cash amount"
            type="number"
            value={clearForm.cash_amount}
            onChange={(e) => setClearForm((f) => ({ ...f, cash_amount: e.target.value }))}
            sx={fieldSx}
          />
          <TextField
            fullWidth
            label="Bank amount"
            type="number"
            value={clearForm.bank_amount}
            onChange={(e) => setClearForm((f) => ({ ...f, bank_amount: e.target.value }))}
            sx={fieldSx}
          />
        </Stack>
      )}

      {/* Live Breakdown Box when Partial Shift or Remaining > 0 */}
      {due > 0.009 && paying > due + 0.01 && (
        <Typography sx={{ fontSize: '0.78rem', color: '#dc2626', fontWeight: 700 }}>
          Payment ({fmtAmt(paying)}) cannot exceed total due ({fmtAmt(due)})
        </Typography>
      )}

      {due > 0.009 && paying <= due + 0.01 && (isPartialShift || shiftedToBalance > 0.009) && (
        <Box
          sx={{
            p: 1.5,
            borderRadius: '12px',
            bgcolor: shiftedToBalance > 0.009 ? '#eff6ff' : '#f8fafc',
            border: '1px solid',
            borderColor: shiftedToBalance > 0.009 ? '#93c5fd' : '#e2e8f0',
          }}
        >
          <Stack spacing={0.5}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Typography sx={{ fontSize: '0.78rem', color: '#475569', fontWeight: 600 }}>
                Paying now (Cash / Bank)
              </Typography>
              <Typography sx={{ fontSize: '0.85rem', fontWeight: 800, color: '#047857', fontFamily: 'ui-monospace, monospace' }}>
                {fmtAmt(paying)}
              </Typography>
            </Stack>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Typography sx={{ fontSize: '0.78rem', color: '#1e40af', fontWeight: 700 }}>
                Shift to employee account balance
              </Typography>
              <Typography sx={{ fontSize: '0.9rem', fontWeight: 900, color: '#1d4ed8', fontFamily: 'ui-monospace, monospace' }}>
                {fmtAmt(shiftedToBalance)}
              </Typography>
            </Stack>
            <Typography sx={{ fontSize: '0.72rem', color: '#475569', pt: 0.35, borderTop: '1px dashed #cbd5e1' }}>
              New employee balance: <strong>{afterHeadline.title}</strong>
              {afterHeadline.tone !== 'clear' ? ` · ${afterHeadline.amount}` : ''}
            </Typography>
          </Stack>
        </Box>
      )}

      <TextField
        fullWidth
        label="Payment note (optional)"
        value={clearForm.payment_reference}
        onChange={(e) => setClearForm((f) => ({ ...f, payment_reference: e.target.value }))}
        sx={fieldSx}
      />
    </Stack>
  );
}
