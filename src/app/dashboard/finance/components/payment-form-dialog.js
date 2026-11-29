'use client';

import { memo, useState, useEffect, useMemo, useCallback } from 'react';
import {
  Box,
  Typography,
  Button,
  TextField,
  Grid,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  CircularProgress,
  InputAdornment,
  Stack,
  Alert,
  FormControl,
  Select,
  MenuItem,
  Divider,
} from '@mui/material';
import { buildFinancePaymentDescription, fmtAmt, numberToUrduWords } from '../payment-form-utils';

const EMPTY_FORM = {
  cash_amount: '',
  discount: '',
  bank_account: '',
  bank_amount: '',
  description: '',
};

function PaymentFormDialog({
  open,
  onClose,
  mode = 'RECEIVE',
  customer,
  currentBalance = 0,
  cashAccounts = [],
  bankAccounts = [],
  defaultCashAccountId = '',
  onSubmit,
  loading = false,
  ledgerSerial = 1,
  initialValues = null,
  editPaymentId = null,
  authOpen = false,
}) {
  const isReceive = mode === 'RECEIVE';
  const isEditing = Boolean(editPaymentId);
  const [form, setForm] = useState(EMPTY_FORM);
  const [descriptionTouched, setDescriptionTouched] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDescriptionTouched(Boolean(initialValues?.description));
    if (initialValues) {
      setForm({
        ...EMPTY_FORM,
        cash_account: initialValues.cash_account || defaultCashAccountId || '',
        cash_amount: initialValues.cash_amount ?? '',
        bank_account: initialValues.bank_account ?? '',
        bank_amount: initialValues.bank_amount ?? '',
        discount: initialValues.discount ?? '',
        description: initialValues.description ?? '',
      });
      return;
    }
    setForm({
      ...EMPTY_FORM,
      cash_account: defaultCashAccountId || '',
      description: buildFinancePaymentDescription(
        mode,
        customer?.cus_name || '',
        '',
        '',
        '',
        bankAccounts,
        ''
      ),
    });
  }, [open, mode, customer?.cus_id, customer?.cus_name, defaultCashAccountId, initialValues, editPaymentId]);

  const totalPreview = useMemo(
    () =>
      parseFloat(form.cash_amount || 0) +
      parseFloat(form.bank_amount || 0) +
      parseFloat(form.discount || 0),
    [form.cash_amount, form.bank_amount, form.discount]
  );

  const balanceAfter = useMemo(
    () => (isReceive ? currentBalance + totalPreview : currentBalance - totalPreview),
    [isReceive, currentBalance, totalPreview]
  );

  const urduWords = useMemo(() => numberToUrduWords(totalPreview), [totalPreview]);

  useEffect(() => {
    if (!open || descriptionTouched) return;
    const timer = setTimeout(() => {
      setForm((prev) => ({
        ...prev,
        description: buildFinancePaymentDescription(
          mode,
          customer?.cus_name || '',
          prev.cash_amount,
          prev.bank_amount,
          prev.bank_account,
          bankAccounts,
          prev.discount
        ),
      }));
    }, 200);
    return () => clearTimeout(timer);
  }, [
    open,
    descriptionTouched,
    mode,
    customer?.cus_name,
    form.cash_amount,
    form.bank_amount,
    form.bank_account,
    form.discount,
    bankAccounts,
  ]);

  const activeCashAccount = useMemo(() => {
    const targetId = form.cash_account || defaultCashAccountId;
    return cashAccounts.find((c) => String(c.cus_id) === String(targetId)) || cashAccounts[0] || null;
  }, [cashAccounts, form.cash_account, defaultCashAccountId]);

  const selectedBankAccount = useMemo(() => {
    if (!form.bank_account) return null;
    return bankAccounts.find((b) => String(b.cus_id) === String(form.bank_account)) || null;
  }, [bankAccounts, form.bank_account]);

  const setField = useCallback((field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  }, []);

  const handleDescriptionChange = useCallback((value) => {
    setDescriptionTouched(true);
    setField('description', value);
  }, [setField]);

  const theme = isReceive
    ? {
        headerBg: '#10b981',
        accountBg: '#f0fdf4',
        accountBorder: '#bbf7d0',
        label: '#166534',
        name: '#14532d',
        balance: '#16a34a',
        wordsBg: '#f0fdf4',
        wordsBorder: '#bbf7d0',
        wordsColor: '#16a34a',
        btnBg: '#10b981',
        btnHover: '#059669',
        title: isEditing ? 'Edit Credit Transaction' : 'Credit Amount Form',
        confirm: isEditing ? 'Update Credit' : 'Confirm Credit',
        afterLabel: 'After Credit Amount',
        afterHint: 'Credit Amount adds the entered amount to the selected account balance.',
      }
    : {
        headerBg: '#ef4444',
        accountBg: '#fef2f2',
        accountBorder: '#fecaca',
        label: '#991b1b',
        name: '#7f1d1d',
        balance: '#dc2626',
        wordsBg: '#fef2f2',
        wordsBorder: '#fecaca',
        wordsColor: '#dc2626',
        btnBg: '#ef4444',
        btnHover: '#dc2626',
        title: isEditing ? 'Edit Debit Transaction' : 'Debit Amount Form',
        confirm: isEditing ? 'Update Debit' : 'Confirm Debit',
        afterLabel: 'After Debit Amount',
        afterHint: 'Debit Amount deducts the entered amount from the selected account balance.',
      };

  const handleDialogClose = () => {
    if (loading) return;
    onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={handleDialogClose}
      maxWidth="sm"
      fullWidth
      disableEnforceFocus={authOpen}
      disableAutoFocus={authOpen}
      hideBackdrop={false}
      sx={{
        '& .MuiDialog-container': {
          justifyContent: 'center',
          alignItems: 'center',
        },
      }}
      PaperProps={{
        sx: {
          position: 'relative',
          overflow: 'hidden',
          borderRadius: 2,
          maxWidth: 600,
          m: { xs: 1, md: 2 },
          ...(authOpen
            ? {
                position: 'absolute',
                left: { xs: 12, md: 'calc(50% - 8px)' },
                top: '50%',
                transform: { xs: 'none', md: 'translate(-100%, -50%)' },
                m: 0,
              }
            : {}),
        },
      }}
    >
      {loading && (
        <Box
          sx={{
            position: 'absolute',
            inset: 0,
            zIndex: 20,
            bgcolor: 'rgba(255,255,255,0.82)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 1.5,
            px: 3,
          }}
        >
          <CircularProgress size={44} />
          <Typography sx={{ fontWeight: 700, color: '#0f172a' }}>Processing payment…</Typography>
          <Typography variant="body2" color="text.secondary" textAlign="center">
            Please wait while we save and generate your receipt
          </Typography>
        </Box>
      )}
      <DialogTitle
        component="div"
        sx={{
          bgcolor: theme.headerBg,
          color: 'white',
          fontWeight: 700,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          px: 3,
          py: 2,
        }}
      >
        <Typography variant="h6" sx={{ fontWeight: 800 }}>
          {theme.title}
        </Typography>
          <Typography
          variant="subtitle1"
          sx={{ fontWeight: 600, bgcolor: 'rgba(255,255,255,0.2)', px: 1.5, py: 0.5, borderRadius: 1 }}
        >
          {isEditing ? `PAY-${editPaymentId}` : `Serial: #${ledgerSerial}`}
        </Typography>
      </DialogTitle>

      <DialogContent sx={{ p: 3 }}>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <Box sx={{ p: 2, bgcolor: theme.accountBg, borderRadius: 2, border: `1px solid ${theme.accountBorder}` }}>
            <Grid container spacing={2}>
              <Grid item xs={12}>
                <Typography variant="caption" sx={{ color: theme.label, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                  Selected Account
                </Typography>
                <Typography variant="h6" sx={{ fontWeight: 700, color: theme.name }}>
                  {customer?.cus_name || 'Individual Account'}
                </Typography>
              </Grid>
              <Grid item xs={12}>
                <Typography variant="caption" sx={{ color: theme.label, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                  Current Balance
                </Typography>
                <Typography variant="h5" sx={{ fontWeight: 800, color: theme.balance }}>
                  PKR {fmtAmt(currentBalance)}
                </Typography>
              </Grid>
            </Grid>
          </Box>

          {totalPreview > 0 && (
            <Alert severity="info" sx={{ py: 0.5 }}>
              <strong>{theme.afterLabel}:</strong> account balance → PKR {fmtAmt(balanceAfter)}{' '}
              <Typography component="span" variant="caption" display="block" color="text.secondary">
                {theme.afterHint}
              </Typography>
            </Alert>
          )}

          <Divider sx={{ my: 1 }} />

          <Box>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 0.5 }}>
              <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#334155' }}>
                Cash Amount
              </Typography>
              {activeCashAccount && (
                <Box
                  sx={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 0.6,
                    bgcolor: '#f0fdf4',
                    border: '1px solid #bbf7d0',
                    borderRadius: '6px',
                    px: 1,
                    py: 0.25,
                  }}
                >
                  <Typography variant="caption" sx={{ fontWeight: 600, color: '#166534', fontSize: '0.75rem' }}>
                    Cash Balance:
                  </Typography>
                  <Typography
                    variant="caption"
                    sx={{
                      fontWeight: 800,
                      fontSize: '0.8rem',
                      color: Number(activeCashAccount.cus_balance || 0) < 0 ? '#dc2626' : '#16a34a',
                    }}
                  >
                    PKR {fmtAmt(activeCashAccount.cus_balance || 0)}
                  </Typography>
                </Box>
              )}
            </Box>
            <TextField
              fullWidth
              type="number"
              value={form.cash_amount}
              onChange={(e) => setField('cash_amount', e.target.value)}
              placeholder="0.00"
              InputProps={{ startAdornment: <InputAdornment position="start">PKR</InputAdornment> }}
            />
          </Box>

          <Box sx={{ display: 'flex', gap: 2, alignItems: 'flex-end' }}>
            <Box sx={{ flex: 1 }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 0.5 }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#334155' }}>
                  Bank Account
                </Typography>
                {selectedBankAccount && (
                  <Box
                    sx={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 0.6,
                      bgcolor: '#eff6ff',
                      border: '1px solid #bfdbfe',
                      borderRadius: '6px',
                      px: 1,
                      py: 0.25,
                    }}
                  >
                    <Typography variant="caption" sx={{ fontWeight: 600, color: '#1e40af', fontSize: '0.75rem' }}>
                      Bank Balance:
                    </Typography>
                    <Typography
                      variant="caption"
                      sx={{
                        fontWeight: 800,
                        fontSize: '0.8rem',
                        color: Number(selectedBankAccount.cus_balance || 0) < 0 ? '#dc2626' : '#2563eb',
                      }}
                    >
                      PKR {fmtAmt(selectedBankAccount.cus_balance || 0)}
                    </Typography>
                  </Box>
                )}
              </Box>
              <FormControl fullWidth>
                <Select
                  value={form.bank_account}
                  onChange={(e) => setField('bank_account', e.target.value)}
                  displayEmpty
                  renderValue={(selected) => {
                    if (!selected) {
                      return <span style={{ color: '#94a3b8' }}>Select Bank Account</span>;
                    }
                    const acc = bankAccounts.find((b) => String(b.cus_id) === String(selected));
                    if (!acc) return 'Select Bank Account';
                    const bal = Number(acc.cus_balance || 0);
                    return (
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', pr: 0.5 }}>
                        <Typography sx={{ fontWeight: 600, fontSize: '0.875rem', color: '#1e293b' }}>
                          {acc.cus_name}
                        </Typography>
                        <Typography
                          sx={{
                            fontWeight: 700,
                            fontSize: '0.8125rem',
                            color: bal < 0 ? '#dc2626' : '#2563eb',
                            ml: 1,
                          }}
                        >
                          PKR {fmtAmt(bal)}
                        </Typography>
                      </Box>
                    );
                  }}
                  sx={{ bgcolor: '#f8fafc' }}
                >
                  <MenuItem value="">
                    <span style={{ color: '#94a3b8' }}>Select Bank Account</span>
                  </MenuItem>
                  {bankAccounts.map((account) => {
                    const bal = Number(account.cus_balance || 0);
                    return (
                      <MenuItem
                        key={account.cus_id}
                        value={account.cus_id}
                        sx={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 2,
                          py: 1,
                          borderBottom: '1px solid #f1f5f9',
                          '&:last-child': { borderBottom: 'none' },
                        }}
                      >
                        <Typography sx={{ fontWeight: 600, fontSize: '0.875rem', color: '#1e293b' }}>
                          {account.cus_name}
                        </Typography>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, ml: 'auto' }}>
                          <Typography sx={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 500 }}>
                            Bal:
                          </Typography>
                          <Typography
                            sx={{
                              fontWeight: 700,
                              fontSize: '0.8125rem',
                              color: bal < 0 ? '#dc2626' : bal > 0 ? '#16a34a' : '#64748b',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            PKR {fmtAmt(bal)}
                          </Typography>
                        </Box>
                      </MenuItem>
                    );
                  })}
                </Select>
              </FormControl>
            </Box>
            <Box sx={{ flex: 1, minHeight: '56px', display: 'flex', alignItems: 'stretch' }}>
              {totalPreview > 0 ? (
                <Box
                  sx={{
                    p: 1.5,
                    bgcolor: theme.wordsBg,
                    borderRadius: 2,
                    border: `1px solid ${theme.wordsBorder}`,
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Typography variant="body1" sx={{ fontWeight: 800, color: theme.wordsColor, fontSize: '1rem', textAlign: 'center' }}>
                    {urduWords}
                  </Typography>
                </Box>
              ) : (
                <Box
                  sx={{
                    p: 1.5,
                    bgcolor: '#f8fafc',
                    borderRadius: 2,
                    border: '1px dashed #cbd5e1',
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Typography variant="caption" sx={{ color: '#94a3b8' }}>
                    Enter amount to see words
                  </Typography>
                </Box>
              )}
            </Box>
          </Box>

          <Box sx={{ display: 'flex', gap: 2 }}>
            <Box sx={{ flex: 1 }}>
              <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#334155', mb: 0.5 }}>
                Bank Amount
              </Typography>
              <TextField
                fullWidth
                type="number"
                value={form.bank_amount}
                onChange={(e) => setField('bank_amount', e.target.value)}
                disabled={!form.bank_account}
                placeholder="0.00"
                InputProps={{ startAdornment: <InputAdornment position="start">PKR</InputAdornment> }}
              />
            </Box>
            <Box sx={{ flex: 1 }}>
              <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#334155', mb: 0.5 }}>
                Discount
              </Typography>
              <TextField
                fullWidth
                placeholder="0.00"
                type="number"
                value={form.discount}
                onChange={(e) => setField('discount', e.target.value)}
                InputProps={{ startAdornment: <InputAdornment position="start">PKR</InputAdornment> }}
              />
            </Box>
          </Box>

          <Divider sx={{ borderStyle: 'dotted', my: 1 }} />

          <Box>
            <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#334155', mb: 0.5 }}>
              Description
            </Typography>
            <TextField
              fullWidth
              multiline
              rows={3}
              value={form.description}
              onChange={(e) => handleDescriptionChange(e.target.value)}
              placeholder="Auto-filled from amounts; you can edit."
              sx={{ bgcolor: '#f8fafc' }}
            />
          </Box>
        </Stack>
      </DialogContent>

      <DialogActions sx={{ p: 3, borderTop: '1px solid #e2e8f0', bgcolor: '#f8fafc' }}>
        <Button onClick={onClose} disabled={loading} sx={{ color: '#64748b' }}>
          Cancel
        </Button>
        <Button
          onClick={() => onSubmit({ ...form, cash_account: defaultCashAccountId || form.cash_account })}
          variant="contained"
          disabled={loading}
          startIcon={loading ? <CircularProgress size={20} color="inherit" /> : null}
          sx={{
            bgcolor: theme.btnBg,
            '&:hover': { bgcolor: theme.btnHover },
            px: 4,
            fontWeight: 700,
          }}
        >
          {loading ? 'Processing...' : theme.confirm}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export default memo(PaymentFormDialog);
