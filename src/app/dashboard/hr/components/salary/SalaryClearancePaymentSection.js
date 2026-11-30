'use client';

import {
  Stack, ToggleButton, ToggleButtonGroup, TextField, Autocomplete, Typography, Button, Box,
} from '@mui/material';
import { HR_FIELD_SX } from '../shared/hrUiShared';

const fieldSx = { ...HR_FIELD_SX, width: '100%' };

const toggleSx = {
  '& .MuiToggleButton-root': {
    textTransform: 'none',
    fontWeight: 700,
    py: 1.1,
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
  fmtAmt,
  cashAccountsList,
  bankAccountsList,
  onFillFullAmount,
}) {
  const due = Math.max(0, parseFloat(grandTotal || 0));
  const cash = parseFloat(clearForm.cash_amount || 0) || 0;
  const bank = parseFloat(clearForm.bank_amount || 0) || 0;
  const paying = cash + bank;

  const selectedCashAcc = cashAccountsList.find((a) => String(a.cus_id) === clearForm.paid_from_account_id);
  const selectedBankAcc = bankAccountsList.find((a) => String(a.cus_id) === clearForm.bank_account_id);

  return (
    <Stack spacing={1.25}>
      <Box sx={{ p: 1.25, px: 2, borderRadius: '12px', bgcolor: '#ecfdf5', border: '1px solid #a7f3d0' }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center">
          <Box>
            <Typography sx={{ fontSize: '0.65rem', fontWeight: 800, color: '#065f46', letterSpacing: '0.06em' }}>
              TOTAL AMOUNT DUE
            </Typography>
            <Typography sx={{ fontWeight: 900, fontSize: '1.25rem', color: '#047857' }}>{fmtAmt(due)}</Typography>
          </Box>
          {due > 0 && onFillFullAmount && (
            <Button
              size="small"
              variant="outlined"
              onClick={onFillFullAmount}
              sx={{ textTransform: 'none', fontWeight: 700, borderRadius: '8px', py: 0.25, px: 1.25, borderColor: '#059669', color: '#047857' }}
            >
              Fill full due
            </Button>
          )}
        </Stack>
      </Box>

      <ToggleButtonGroup
        exclusive
        fullWidth
        size="small"
        value={clearForm.paymentMethod}
        onChange={(_, val) => {
          if (!val) return;
          setClearForm((f) => ({
            ...f,
            paymentMethod: val,
            paid_from_account_id: val === 'BANK' ? '' : f.paid_from_account_id,
            bank_account_id: val === 'CASH' ? '' : f.bank_account_id,
            cash_amount: val === 'BANK' ? '' : (f.cash_amount || (due > 0 ? String(due) : '')),
            bank_amount: val === 'CASH' ? '' : (f.bank_amount || (due > 0 ? String(due) : '')),
          }));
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
          label="Cash amount (you pay)"
          type="number"
          placeholder={due > 0 ? String(due) : '0'}
          value={clearForm.cash_amount}
          onChange={(e) => setClearForm((f) => ({ ...f, cash_amount: e.target.value, bank_amount: '' }))}
          sx={fieldSx}
        />
      )}

      {clearForm.paymentMethod === 'BANK' && (
        <TextField
          fullWidth
          label="Bank amount (you pay)"
          type="number"
          placeholder={due > 0 ? String(due) : '0'}
          value={clearForm.bank_amount}
          onChange={(e) => setClearForm((f) => ({ ...f, bank_amount: e.target.value, cash_amount: '' }))}
          sx={fieldSx}
        />
      )}

      {clearForm.paymentMethod === 'PARTIAL' && (
        <Stack spacing={1.5}>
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
          {paying > 0 && (
            <Typography sx={{ fontSize: '0.75rem', color: paying > due + 0.01 ? '#dc2626' : '#64748b', fontWeight: 600 }}>
              Paying now: {fmtAmt(paying)}
              {due > 0 && paying <= due + 0.01 ? ` · Remaining due: ${fmtAmt(Math.max(0, due - paying))}` : ''}
              {due > 0 && paying > due + 0.01 ? ` · Cannot exceed ${fmtAmt(due)}` : ''}
            </Typography>
          )}
        </Stack>
      )}

      {(clearForm.paymentMethod === 'CASH' || clearForm.paymentMethod === 'BANK') && paying > 0 && due > 0 && (
        <Typography sx={{ fontSize: '0.75rem', color: paying > due + 0.01 ? '#dc2626' : '#64748b', fontWeight: 600 }}>
          Paying now: {fmtAmt(paying)}
          {paying <= due + 0.01 ? ` · Remaining due: ${fmtAmt(Math.max(0, due - paying))}` : ` · Max ${fmtAmt(due)}`}
        </Typography>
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
