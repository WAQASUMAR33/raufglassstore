'use client';

import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Box, Typography, Button, Stack, Card, Chip, Divider, Switch, FormControlLabel,
  Grid, TextField, MenuItem, CircularProgress, Alert, Dialog, DialogTitle,
  DialogContent, DialogActions, Checkbox, LinearProgress, IconButton, InputAdornment,
} from '@mui/material';
import {
  WhatsApp as WhatsAppIcon,
  CheckCircle as CheckIcon,
  Send as SendIcon,
  QrCode2 as QrIcon,
  Refresh as RefreshIcon,
  Logout as LogoutIcon,
  Image as ImageIcon,
  Search as SearchIcon,
  Stop as StopIcon,
  Campaign as BulkIcon,
  Shield as ShieldIcon,
  Close as CloseIcon,
  AttachFile as AttachIcon,
  Lock as LockIcon,
  LockOpen as LockOpenIcon,
  Visibility as VisibilityIcon,
  VisibilityOff as VisibilityOffIcon,
} from '@mui/icons-material';
import {
  isLocalBridgeProvider,
  checkWhatsAppBridgeStatus,
  fetchWhatsAppQrCode,
  logoutWhatsAppBridge,
  sendWhatsAppMessageSmart,
  generateSampleTestBillDataUrl,
} from '@/lib/whatsapp-client';
import { isUsablePhoneValue, resolveCustomerWhatsAppPhone } from '@/lib/whatsapp-local';

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export default function WhatsAppAutomationPanel({ showSnackbar }) {
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [lockPassword, setLockPassword] = useState('');
  const [showLockPassword, setShowLockPassword] = useState(false);
  const [unlockLoading, setUnlockLoading] = useState(false);
  const [unlockError, setUnlockError] = useState('');

  useEffect(() => {
    try {
      if (typeof window !== 'undefined' && sessionStorage.getItem('wa_settings_unlocked') === '1') {
        setIsUnlocked(true);
      }
    } catch { /* ignore */ }
  }, []);

  const handleUnlockSubmit = async (e) => {
    e?.preventDefault();
    if (!lockPassword) {
      setUnlockError('Please enter the password');
      return;
    }
    setUnlockLoading(true);
    setUnlockError('');
    try {
      const res = await fetch('/api/whatsapp/unlock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: lockPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setIsUnlocked(true);
        setLockPassword('');
        setUnlockError('');
        try {
          sessionStorage.setItem('wa_settings_unlocked', '1');
        } catch { /* ignore */ }
      } else {
        setUnlockError(data.error || 'Incorrect password');
      }
    } catch {
      setUnlockError('Could not verify password. Please try again.');
    } finally {
      setUnlockLoading(false);
    }
  };

  const handleLockSettings = () => {
    setIsUnlocked(false);
    setLockPassword('');
    setUnlockError('');
    try {
      sessionStorage.removeItem('wa_settings_unlocked');
    } catch { /* ignore */ }
  };

  const [waConfig, setWaConfig] = useState({
    is_enabled: true,
    provider_mode: 'LOCAL_FREE',
    api_provider: 'local-free',
    api_url: 'http://127.0.0.1:3778',
    media_url: 'http://127.0.0.1:3778',
    default_country_code: '92',
    instance_id: '',
    api_token: '',
    auto_send_on_sale: true,
    auto_send_bill: true,
    custom_caption: 'Assalam-o-Alaikum, here is your bill from Zain Traders Mandi Bahauddin. Thank you for your business! Ph: 0302-2133218, 0347-7743218',
  });
  const [waConnection, setWaConnection] = useState({ checked: false, connected: false, message: '', state: 'offline', phone: null, antiBan: null });
  const [waLoading, setWaLoading] = useState(false);
  const [waSaving, setWaSaving] = useState(false);
  const [waChecking, setWaChecking] = useState(false);
  const [waTestingText, setWaTestingText] = useState(false);
  const [waTestingImage, setWaTestingImage] = useState(false);
  const [waLoggingOut, setWaLoggingOut] = useState(false);
  const [waTestPhone, setWaTestPhone] = useState('');

  // QR Dialog state (auto-polling until linked)
  const [qrDialogOpen, setQrDialogOpen] = useState(false);
  const [qrState, setQrState] = useState({ loading: false, type: 'pending', dataUrl: '', message: '' });

  // Bulk Messaging state (Anti-Ban protected)
  const [customers, setCustomers] = useState([]);
  const [customersLoading, setCustomersLoading] = useState(false);
  const [contactSearch, setContactSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [bulkMessage, setBulkMessage] = useState('Assalam-o-Alaikum {name}, ');
  const [bulkImageDataUrl, setBulkImageDataUrl] = useState('');
  const [bulkImageName, setBulkImageName] = useState('');
  const [bulkRunning, setBulkRunning] = useState(false);
  const [bulkStatusText, setBulkStatusText] = useState('');
  const [bulkProgress, setBulkProgress] = useState({ done: 0, total: 0, sent: 0, failed: 0 });
  const [bulkLogs, setBulkLogs] = useState([]);
  const bulkStopRef = useRef(false);

  const isLocal = isLocalBridgeProvider(waConfig);

  const refreshStatus = useCallback(async (cfgOverride = null, silent = false) => {
    const cfg = cfgOverride || waConfig;
    setWaChecking(true);
    try {
      const status = await checkWhatsAppBridgeStatus(cfg);
      setWaConnection({ checked: true, ...status });
      if (!silent) {
        showSnackbar(
          status.connected
            ? `WhatsApp Connected${status.phone ? ` (+${status.phone})` : ''}`
            : (status.message || 'Not connected'),
          status.connected ? 'success' : 'warning'
        );
      }
      return status;
    } catch (err) {
      const fallback = { checked: true, connected: false, message: err.message || 'Check failed' };
      setWaConnection(fallback);
      if (!silent) showSnackbar(fallback.message, 'error');
      return fallback;
    } finally {
      setWaChecking(false);
    }
  }, [waConfig, showSnackbar]);

  const loadSettings = useCallback(async () => {
    setWaLoading(true);
    try {
      const res = await fetch('/api/whatsapp/settings', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        const rawSettings = data.settings || {};
        const nextUrl =
          rawSettings.api_url &&
          !String(rawSettings.api_url).includes('green-api') &&
          !String(rawSettings.api_url).includes('greenapi') &&
          !String(rawSettings.api_url).includes('ultramsg')
            ? rawSettings.api_url
            : 'http://127.0.0.1:3778';
        const nextCfg = {
          ...waConfig,
          ...rawSettings,
          api_provider: 'local-free',
          provider_mode: 'LOCAL_FREE',
          api_url: nextUrl,
        };
        setWaConfig(nextCfg);
        if (data.connection && !data.connection.browserLocal && isLocalBridgeProvider(rawSettings)) {
          setWaConnection({ checked: true, ...data.connection });
        } else {
          await refreshStatus(nextCfg, true);
        }
      }
    } catch (err) {
      console.error('Failed to fetch WhatsApp settings:', err);
    } finally {
      setWaLoading(false);
    }
  }, []);

  const loadCustomersForBulk = useCallback(async () => {
    setCustomersLoading(true);
    try {
      const res = await fetch('/api/customers?dropdown=true');
      if (res.ok) {
        const data = await res.json();
        const list = Array.isArray(data) ? data : (data.customers || []);
        const valid = list
          .map((c) => {
            const phone = resolveCustomerWhatsAppPhone(c);
            const rawPhone = isUsablePhoneValue(c.cus_phone_no)
              ? c.cus_phone_no
              : (isUsablePhoneValue(c.cus_phone_no2) ? c.cus_phone_no2 : '');
            return { ...c, waPhone: phone, displayPhone: rawPhone };
          })
          .filter((c) => Boolean(c.waPhone));
        setCustomers(valid);
      }
    } catch { /* ignore */ }
    finally {
      setCustomersLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isUnlocked) return;
    loadSettings();
    loadCustomersForBulk();
  }, [isUnlocked, loadSettings, loadCustomersForBulk]);

  // Auto-poll QR dialog every 2.5s until linked
  useEffect(() => {
    if (!qrDialogOpen) return undefined;
    let cancelled = false;

    const pollQr = async () => {
      try {
        const res = await fetchWhatsAppQrCode(waConfig);
        if (cancelled) return;
        if (res.type === 'alreadyLogged') {
          setQrState({ loading: false, type: 'alreadyLogged', dataUrl: '', message: res.message || 'Connected!' });
          showSnackbar(`WhatsApp linked successfully${res.phone ? ` (+${res.phone})` : ''}!`, 'success');
          await refreshStatus(waConfig, true);
          setTimeout(() => {
            if (!cancelled) setQrDialogOpen(false);
          }, 1200);
        } else if (res.type === 'qrCode' && res.message) {
          setQrState({
            loading: false,
            type: 'qrCode',
            dataUrl: res.dataUrl || `data:image/png;base64,${res.message}`,
            message: 'Open WhatsApp on your phone → Linked Devices → Link a Device and scan this QR code.',
          });
        } else {
          setQrState({
            loading: true,
            type: 'pending',
            dataUrl: '',
            message: res.message || 'Generating QR code, please wait…',
          });
        }
      } catch (err) {
        if (!cancelled) {
          setQrState({
            loading: false,
            type: 'error',
            dataUrl: '',
            message: err.message || 'Could not reach local bridge. Start WhatsAppBridgeHost.exe on this PC.',
          });
        }
      }
    };

    setQrState({ loading: true, type: 'pending', dataUrl: '', message: 'Connecting to local WhatsApp bridge…' });
    pollQr();
    const interval = setInterval(pollQr, 2500);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [qrDialogOpen, waConfig, refreshStatus, showSnackbar]);

  const handleSaveSettings = async (e) => {
    e?.preventDefault();
    const safeUrl = (waConfig.api_url || '').trim().replace(/\/+$/, '') || 'http://127.0.0.1:3778';
    if (typeof window !== 'undefined' && safeUrl.toLowerCase() === window.location.origin.toLowerCase()) {
      showSnackbar('WhatsApp Bridge URL cannot be this POS website URL itself. Enter your WhatsApp bridge URL (e.g. your Vercel bridge URL or http://127.0.0.1:3778).', 'error');
      return;
    }
    setWaSaving(true);
    try {
      const payload = {
        ...waConfig,
        api_provider: 'local-free',
        provider_mode: 'LOCAL_FREE',
        api_url: safeUrl,
        media_url: safeUrl,
        auto_send_bill: Boolean(waConfig.auto_send_on_sale),
        bill_caption: waConfig.custom_caption,
      };
      const res = await fetch('/api/whatsapp/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setWaConfig(payload);
        showSnackbar('WhatsApp settings saved successfully!', 'success');
        if (data.connection && !data.connection.browserLocal) {
          setWaConnection({ checked: true, ...data.connection });
        } else {
          await refreshStatus(payload, true);
        }
      } else {
        showSnackbar(data.error || 'Failed to save WhatsApp settings', 'error');
      }
    } catch {
      showSnackbar('Error saving WhatsApp settings', 'error');
    } finally {
      setWaSaving(false);
    }
  };

  const handleSendTestText = async () => {
    if (!waTestPhone.trim()) {
      showSnackbar('Enter a recipient phone number (e.g. 03022133218)', 'error');
      return;
    }
    setWaTestingText(true);
    try {
      const text = `Assalam-o-Alaikum! 🌟\nTest message from Zain Traders Mandi Bahauddin POS.\nYour ${isLocal ? '100% Free Local WhatsApp Bridge' : 'WhatsApp Gateway'} is connected and working!`;
      await sendWhatsAppMessageSmart({
        settings: waConfig,
        phone: waTestPhone.trim(),
        text,
      });
      showSnackbar('Test text message sent successfully!', 'success');
      await refreshStatus(waConfig, true);
    } catch (err) {
      showSnackbar(err.message || 'Failed to send test message', 'error');
    } finally {
      setWaTestingText(false);
    }
  };

  const handleSendTestBillImage = async () => {
    if (!waTestPhone.trim()) {
      showSnackbar('Enter a recipient phone number (e.g. 03022133218)', 'error');
      return;
    }
    setWaTestingImage(true);
    try {
      const sampleImg = generateSampleTestBillDataUrl();
      await sendWhatsAppMessageSmart({
        settings: waConfig,
        phone: waTestPhone.trim(),
        image: sampleImg,
        fileName: 'test-bill.png',
        caption: `${waConfig.custom_caption || 'Test Bill'}\nInvoice #TEST-001\nGrand Total: Rs. 3,500`,
      });
      showSnackbar('Test bill image sent successfully!', 'success');
      await refreshStatus(waConfig, true);
    } catch (err) {
      showSnackbar(err.message || 'Failed to send test bill image', 'error');
    } finally {
      setWaTestingImage(false);
    }
  };

  const handleUnlinkWhatsApp = async () => {
    if (!window.confirm('Unlink the current WhatsApp session and generate a fresh QR code?')) return;
    setWaLoggingOut(true);
    try {
      await logoutWhatsAppBridge(waConfig);
      showSnackbar('WhatsApp unlinked. Scan the new QR code to re-link.', 'info');
      setWaConnection({ checked: true, connected: false, state: 'notAuthorized', phone: null, message: 'Unlinked — scan new QR' });
      setQrDialogOpen(true);
    } catch (err) {
      showSnackbar(err.message || 'Failed to unlink WhatsApp', 'error');
    } finally {
      setWaLoggingOut(false);
    }
  };

  // ─── Bulk Messaging Helpers ────────────────────────────────────────────────
  const filteredContacts = useMemo(() => {
    const q = contactSearch.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter((c) =>
      String(c.cus_name || '').toLowerCase().includes(q)
      || String(c.displayPhone || '').toLowerCase().includes(q)
      || String(c.waPhone || '').includes(q)
    );
  }, [customers, contactSearch]);

  const toggleContact = (cusId) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(cusId)) next.delete(cusId);
      else next.add(cusId);
      return next;
    });
  };

  const handleSelectAllFiltered = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      filteredContacts.forEach((c) => next.add(c.cus_id));
      return next;
    });
  };

  const handleUnselectAll = () => {
    setSelectedIds(new Set());
  };

  const handleBulkImagePick = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setBulkImageDataUrl(String(reader.result || ''));
      setBulkImageName(file.name);
    };
    reader.readAsDataURL(file);
  };

  const cancellableWait = async (totalSec, labelFn) => {
    for (let rem = totalSec; rem > 0; rem--) {
      if (bulkStopRef.current) return false;
      setBulkStatusText(labelFn(rem));
      await new Promise((r) => setTimeout(r, 1000));
    }
    return !bulkStopRef.current;
  };

  const handleStartBulkSend = async () => {
    const targets = customers.filter((c) => selectedIds.has(c.cus_id));
    if (targets.length === 0) {
      showSnackbar('Select at least one customer to message', 'error');
      return;
    }
    if (!bulkMessage.trim() && !bulkImageDataUrl) {
      showSnackbar('Enter a message or attach an image', 'error');
      return;
    }

    bulkStopRef.current = false;
    setBulkRunning(true);
    setBulkLogs([]);
    setBulkProgress({ done: 0, total: targets.length, sent: 0, failed: 0 });

    let nextCooldownAt = randomInt(15, 20);
    let sentInBatch = 0;
    let sentCount = 0;
    let failedCount = 0;

    for (let i = 0; i < targets.length; i++) {
      if (bulkStopRef.current) break;

      const c = targets[i];
      const personalized = bulkMessage.replace(/\{name\}/gi, c.cus_name || 'Customer').trim();
      setBulkStatusText(`Sending ${i + 1}/${targets.length} to ${c.cus_name} (${c.displayPhone || c.waPhone})…`);

      try {
        await sendWhatsAppMessageSmart({
          settings: waConfig,
          phone: c.waPhone,
          text: !bulkImageDataUrl ? personalized : undefined,
          image: bulkImageDataUrl || undefined,
          caption: personalized,
          fileName: bulkImageName || 'broadcast.jpg',
          isBulk: true,
        });
        sentCount += 1;
        sentInBatch += 1;
        setBulkLogs((prev) => [{ name: c.cus_name, phone: c.displayPhone || c.waPhone, ok: true, msg: 'Sent' }, ...prev]);
      } catch (err) {
        failedCount += 1;
        const msg = err.message || 'Send failed';
        setBulkLogs((prev) => [{ name: c.cus_name, phone: c.displayPhone || c.waPhone, ok: false, msg }, ...prev]);
        // Stop automatically if daily/hourly anti-ban quota is reached
        if (/limit reached|quota/i.test(msg)) {
          showSnackbar(msg, 'warning');
          bulkStopRef.current = true;
          break;
        }
      }

      setBulkProgress({ done: i + 1, total: targets.length, sent: sentCount, failed: failedCount });

      if (i < targets.length - 1 && !bulkStopRef.current) {
        // Automatic 2–3 minute cooldown pause every 15–20 messages
        if (sentInBatch >= nextCooldownAt) {
          const cooldownSec = randomInt(120, 180);
          sentInBatch = 0;
          nextCooldownAt = randomInt(15, 20);
          const cont = await cancellableWait(
            cooldownSec,
            (rem) => `Anti-ban cooldown pause after batch (${Math.floor(rem / 60)}m ${rem % 60}s remaining)…`
          );
          if (!cont) break;
        } else {
          // Randomized 8–15 second delay between recipients
          const gapSec = randomInt(8, 15);
          const cont = await cancellableWait(
            gapSec,
            (rem) => `Anti-ban delay before next recipient (${rem}s)…`
          );
          if (!cont) break;
        }
      }
    }

    setBulkRunning(false);
    setBulkStatusText(
      bulkStopRef.current
        ? `Stopped — Sent: ${sentCount}, Failed: ${failedCount}`
        : `Completed — Sent: ${sentCount}, Failed: ${failedCount}`
    );
    await refreshStatus(waConfig, true);
  };

  const handleStopBulk = () => {
    bulkStopRef.current = true;
    setBulkStatusText('Stopping immediately…');
  };

  const antiBan = waConnection?.antiBan;

  if (!isUnlocked) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', py: 6, px: 2 }}>
        <Card
          variant="outlined"
          sx={{
            maxWidth: 420,
            width: '100%',
            p: 3.5,
            borderRadius: 3,
            boxShadow: '0 8px 30px rgba(15, 23, 42, 0.06)',
          }}
        >
          <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', mb: 2.5 }}>
            <Box
              sx={{
                width: 56,
                height: 56,
                borderRadius: '50%',
                bgcolor: '#dcfce7',
                color: '#15803d',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                mb: 1.5,
              }}
            >
              <LockIcon sx={{ fontSize: 28 }} />
            </Box>
            <Typography variant="h6" sx={{ fontWeight: 800 }}>
              WhatsApp Settings Locked
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              Enter the password to access WhatsApp gateway configuration and bulk messaging.
            </Typography>
          </Box>

          <Box component="form" onSubmit={handleUnlockSubmit}>
            <Stack spacing={2}>
              {unlockError && (
                <Alert severity="error" sx={{ borderRadius: 2, py: 0.25 }}>
                  {unlockError}
                </Alert>
              )}
              <TextField
                fullWidth
                size="small"
                autoFocus
                label="Password"
                type={showLockPassword ? 'text' : 'password'}
                value={lockPassword}
                onChange={(e) => {
                  setLockPassword(e.target.value);
                  if (unlockError) setUnlockError('');
                }}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <LockIcon fontSize="small" color="action" />
                    </InputAdornment>
                  ),
                  endAdornment: (
                    <InputAdornment position="end">
                      <IconButton
                        size="small"
                        onClick={() => setShowLockPassword((v) => !v)}
                        edge="end"
                        aria-label="Toggle password visibility"
                      >
                        {showLockPassword ? <VisibilityOffIcon fontSize="small" /> : <VisibilityIcon fontSize="small" />}
                      </IconButton>
                    </InputAdornment>
                  ),
                }}
              />
              <Button
                type="submit"
                variant="contained"
                fullWidth
                disabled={unlockLoading}
                startIcon={unlockLoading ? <CircularProgress size={16} color="inherit" /> : <LockOpenIcon />}
                sx={{
                  bgcolor: '#16a34a',
                  fontWeight: 700,
                  textTransform: 'none',
                  borderRadius: 2,
                  py: 1,
                  '&:hover': { bgcolor: '#15803d' },
                }}
              >
                {unlockLoading ? 'Verifying…' : 'Unlock WhatsApp Settings'}
              </Button>
            </Stack>
          </Box>
        </Card>
      </Box>
    );
  }

  return (
    <Box sx={{ mt: 1 }}>
      <Grid container spacing={3}>
        {/* Left: Gateway Configuration */}
        <Grid item xs={12} md={7}>
          <Card variant="outlined" sx={{ p: 3, borderRadius: 2.5 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1.5, mb: 2 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                <Box sx={{ p: 1.25, borderRadius: 2, bgcolor: '#dcfce7', color: '#16a34a', display: 'flex' }}>
                  <WhatsAppIcon />
                </Box>
                <Box>
                  <Typography variant="h6" sx={{ fontWeight: 800, lineHeight: 1.2 }}>
                    WhatsApp Gateway Settings
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    WhatsApp automation for bills, invoices &amp; bulk messages
                  </Typography>
                </Box>
              </Box>
              <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                <Chip
                  icon={waConnection.connected ? <CheckIcon /> : undefined}
                  label={
                    !waConfig.is_enabled
                      ? 'Disabled'
                      : waConnection.connected
                        ? `Connected${waConnection.phone ? ` (+${waConnection.phone})` : ''}`
                        : (waConnection.message || 'Not Linked')
                  }
                  color={!waConfig.is_enabled ? 'default' : waConnection.connected ? 'success' : 'warning'}
                  variant="outlined"
                  sx={{ fontWeight: 700 }}
                />
                <Button
                  size="small"
                  variant="outlined"
                  color="inherit"
                  onClick={handleLockSettings}
                  startIcon={<LockIcon sx={{ fontSize: 15 }} />}
                  sx={{ textTransform: 'none', fontWeight: 700, borderRadius: 2, fontSize: '0.75rem', py: 0.45 }}
                >
                  Lock
                </Button>
              </Stack>
            </Box>

            {isLocal && antiBan && (
              <Box sx={{ mb: 2, p: 1.5, borderRadius: 2, bgcolor: '#f0fdf4', border: '1px solid #bbf7d0', display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center' }}>
                <ShieldIcon sx={{ fontSize: 18, color: '#15803d' }} />
                <Typography sx={{ fontSize: '0.75rem', fontWeight: 800, color: '#166534' }}>Anti-Ban Quotas:</Typography>
                <Chip size="small" label={`Today: ${antiBan.totalSentToday}/${antiBan.maxTotalPerDay}`} sx={{ fontWeight: 700, fontSize: '0.72rem' }} />
                <Chip size="small" label={`Bulk/Day: ${antiBan.bulkSentToday}/${antiBan.maxBulkPerDay}`} sx={{ fontWeight: 700, fontSize: '0.72rem' }} />
                <Chip size="small" label={`Bulk/Hr: ${antiBan.bulkSentLastHour}/${antiBan.maxBulkPerHour}`} sx={{ fontWeight: 700, fontSize: '0.72rem' }} />
              </Box>
            )}

            <Divider sx={{ my: 2 }} />

            <Box component="form" onSubmit={handleSaveSettings}>
              <Stack spacing={2}>
                <Box sx={{ p: 1.75, bgcolor: '#f8fafc', borderRadius: 2, border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: 1 }}>
                  <FormControlLabel
                    control={
                      <Switch
                        checked={Boolean(waConfig.is_enabled)}
                        onChange={(e) => setWaConfig({ ...waConfig, is_enabled: e.target.checked })}
                        color="success"
                      />
                    }
                    label={
                      <Box>
                        <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>Enable WhatsApp Automation</Typography>
                        <Typography variant="caption" color="text.secondary">Send invoices & bulk messages directly from POS</Typography>
                      </Box>
                    }
                  />
                  <FormControlLabel
                    control={
                      <Switch
                        checked={Boolean(waConfig.auto_send_on_sale)}
                        onChange={(e) => setWaConfig({ ...waConfig, auto_send_on_sale: e.target.checked, auto_send_bill: e.target.checked })}
                        color="success"
                        disabled={!waConfig.is_enabled}
                      />
                    }
                    label={
                      <Box>
                        <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>Auto-Send Bill on &quot;Save Sale&quot;</Typography>
                        <Typography variant="caption" color="text.secondary">Automatically captures and sends the bill PNG/JPG when saving a sale</Typography>
                      </Box>
                    }
                  />
                </Box>

                <Grid container spacing={2}>
                  <Grid item xs={12} sm={6}>
                    <TextField
                      select
                      fullWidth
                      size="small"
                      label="Gateway Provider"
                      value="local-free"
                      onChange={() => {
                        setWaConfig({
                          ...waConfig,
                          api_provider: 'local-free',
                          provider_mode: 'LOCAL_FREE',
                          api_url: waConfig.api_url || 'http://127.0.0.1:3778',
                        });
                      }}
                    >
                      <MenuItem value="local-free">WhatsApp</MenuItem>
                    </TextField>
                  </Grid>
                  <Grid item xs={12} sm={4}>
                    <TextField
                      fullWidth
                      size="small"
                      label="WhatsApp Bridge URL"
                      placeholder="https://your-bridge.vercel.app or http://127.0.0.1:3778"
                      value={waConfig.api_url || ''}
                      onChange={(e) => setWaConfig({ ...waConfig, api_url: e.target.value, media_url: e.target.value })}
                    />
                  </Grid>
                  <Grid item xs={12} sm={2}>
                    <TextField
                      fullWidth
                      size="small"
                      label="Country Code"
                      placeholder="92"
                      value={waConfig.default_country_code || '92'}
                      onChange={(e) => setWaConfig({ ...waConfig, default_country_code: e.target.value.replace(/\D/g, '') })}
                    />
                  </Grid>
                </Grid>

                <TextField
                  fullWidth
                  size="small"
                  multiline
                  rows={2}
                  label="Default Bill Caption"
                  value={waConfig.custom_caption || ''}
                  onChange={(e) => setWaConfig({ ...waConfig, custom_caption: e.target.value, bill_caption: e.target.value })}
                />

                <Stack direction="row" spacing={1.25} flexWrap="wrap" useFlexGap justifyContent="space-between" sx={{ pt: 0.5 }}>
                  <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                    <Button
                      variant="outlined"
                      size="small"
                      disabled={waChecking}
                      onClick={() => refreshStatus(waConfig, false)}
                      startIcon={waChecking ? <CircularProgress size={16} /> : <RefreshIcon />}
                      sx={{ textTransform: 'none', fontWeight: 700, borderRadius: 2 }}
                    >
                      Check Status
                    </Button>
                    {isLocal && (
                      <>
                        <Button
                          variant="contained"
                          size="small"
                          onClick={() => setQrDialogOpen(true)}
                          startIcon={<QrIcon />}
                          sx={{ textTransform: 'none', fontWeight: 700, borderRadius: 2, bgcolor: '#0f172a', '&:hover': { bgcolor: '#1e293b' } }}
                        >
                          Scan QR Code
                        </Button>
                        <Button
                          variant="outlined"
                          color="error"
                          size="small"
                          disabled={waLoggingOut}
                          onClick={handleUnlinkWhatsApp}
                          startIcon={waLoggingOut ? <CircularProgress size={16} /> : <LogoutIcon />}
                          sx={{ textTransform: 'none', fontWeight: 700, borderRadius: 2 }}
                        >
                          Unlink / New QR
                        </Button>
                      </>
                    )}
                  </Stack>

                  <Button
                    type="submit"
                    variant="contained"
                    disabled={waSaving || waLoading}
                    startIcon={waSaving ? <CircularProgress size={16} color="inherit" /> : <CheckIcon />}
                    sx={{ bgcolor: '#16a34a', fontWeight: 700, textTransform: 'none', borderRadius: 2, '&:hover': { bgcolor: '#15803d' } }}
                  >
                    {waSaving ? 'Saving…' : 'Save Settings'}
                  </Button>
                </Stack>
              </Stack>
            </Box>
          </Card>
        </Grid>

        {/* Right: Test Dispatch & Local Bridge Info */}
        <Grid item xs={12} md={5}>
          <Stack spacing={2.5}>
            <Card variant="outlined" sx={{ p: 2.5, borderRadius: 2.5 }}>
              <Typography variant="h6" sx={{ fontWeight: 800, mb: 0.75, display: 'flex', alignItems: 'center', gap: 1 }}>
                <SendIcon color="success" fontSize="small" /> Test WhatsApp Dispatch
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                Send a live text message or sample bill image to verify linking and image upload.
              </Typography>
              <Stack spacing={1.5}>
                <TextField
                  fullWidth
                  size="small"
                  label="Recipient Phone Number"
                  placeholder="e.g. 03022133218"
                  value={waTestPhone}
                  onChange={(e) => setWaTestPhone(e.target.value)}
                />
                <Stack direction="row" spacing={1.25}>
                  <Button
                    variant="outlined"
                    fullWidth
                    disabled={waTestingText || !waConfig.is_enabled}
                    onClick={handleSendTestText}
                    startIcon={waTestingText ? <CircularProgress size={16} /> : <SendIcon />}
                    sx={{ textTransform: 'none', fontWeight: 700, borderRadius: 2, borderColor: '#16a34a', color: '#15803d' }}
                  >
                    {waTestingText ? 'Sending…' : 'Send Test Message'}
                  </Button>
                  <Button
                    variant="contained"
                    fullWidth
                    disabled={waTestingImage || !waConfig.is_enabled}
                    onClick={handleSendTestBillImage}
                    startIcon={waTestingImage ? <CircularProgress size={16} color="inherit" /> : <ImageIcon />}
                    sx={{ textTransform: 'none', fontWeight: 700, borderRadius: 2, bgcolor: '#0284c7', '&:hover': { bgcolor: '#0369a1' } }}
                  >
                    {waTestingImage ? 'Sending…' : 'Send Test Bill Image'}
                  </Button>
                </Stack>
              </Stack>
            </Card>
          </Stack>
        </Grid>

        {/* Bottom Full Width: Anti-Ban Bulk Messaging */}
        <Grid item xs={12}>
          <Card variant="outlined" sx={{ p: 3, borderRadius: 2.5 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1.5, mb: 2 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
                <Box sx={{ p: 1, borderRadius: 2, bgcolor: '#eff6ff', color: '#1d4ed8', display: 'flex' }}>
                  <BulkIcon />
                </Box>
                <Box>
                  <Typography variant="h6" sx={{ fontWeight: 800, lineHeight: 1.2 }}>
                    Anti-Ban Bulk WhatsApp Messaging
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    Randomized 8–15s delay per contact · Automatic 2–3 min cooldown every 15–20 messages · Human typing simulation · Daily/hourly quota guard
                  </Typography>
                </Box>
              </Box>
              <Chip
                icon={<ShieldIcon sx={{ fontSize: 16 }} />}
                label={`${selectedIds.size} of ${customers.length} customers selected`}
                color="primary"
                variant="outlined"
                sx={{ fontWeight: 700 }}
              />
            </Box>

            <Grid container spacing={2.5}>
              {/* Contact Picker */}
              <Grid item xs={12} md={5}>
                <Stack spacing={1.25}>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <TextField
                      fullWidth
                      size="small"
                      placeholder="Search customers by name or phone…"
                      value={contactSearch}
                      onChange={(e) => setContactSearch(e.target.value)}
                      InputProps={{
                        startAdornment: (
                          <InputAdornment position="start">
                            <SearchIcon fontSize="small" color="action" />
                          </InputAdornment>
                        ),
                      }}
                    />
                  </Stack>
                  <Stack direction="row" spacing={1}>
                    <Button size="small" variant="outlined" disabled={bulkRunning} onClick={handleSelectAllFiltered} sx={{ textTransform: 'none', fontWeight: 700 }}>
                      Select All ({filteredContacts.length})
                    </Button>
                    <Button size="small" variant="outlined" color="inherit" disabled={bulkRunning} onClick={handleUnselectAll} sx={{ textTransform: 'none', fontWeight: 700 }}>
                      Unselect All
                    </Button>
                  </Stack>

                  <Box sx={{ maxHeight: 280, overflowY: 'auto', border: '1px solid #e2e8f0', borderRadius: 2, bgcolor: '#fff' }}>
                    {customersLoading ? (
                      <Box sx={{ p: 3, textAlign: 'center' }}><CircularProgress size={24} /></Box>
                    ) : filteredContacts.length === 0 ? (
                      <Typography sx={{ p: 2.5, textAlign: 'center', color: '#64748b', fontSize: '0.84rem' }}>
                        No customers with valid WhatsApp phone numbers found.
                      </Typography>
                    ) : (
                      filteredContacts.map((c) => {
                        const checked = selectedIds.has(c.cus_id);
                        return (
                          <Box
                            key={c.cus_id}
                            onClick={() => !bulkRunning && toggleContact(c.cus_id)}
                            sx={{
                              px: 1.25,
                              py: 0.65,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              borderBottom: '1px solid #f1f5f9',
                              cursor: bulkRunning ? 'default' : 'pointer',
                              bgcolor: checked ? '#f0fdf4' : 'transparent',
                              '&:hover': { bgcolor: bulkRunning ? undefined : '#f8fafc' },
                            }}
                          >
                            <Stack direction="row" alignItems="center" spacing={0.75} sx={{ minWidth: 0 }}>
                              <Checkbox size="small" checked={checked} disabled={bulkRunning} sx={{ p: 0.25 }} />
                              <Typography sx={{ fontSize: '0.82rem', fontWeight: 700 }} noWrap>{c.cus_name}</Typography>
                            </Stack>
                            <Typography sx={{ fontSize: '0.75rem', color: '#64748b', fontFamily: 'monospace', flexShrink: 0 }}>
                              {c.displayPhone || c.waPhone}
                            </Typography>
                          </Box>
                        );
                      })
                    )}
                  </Box>
                </Stack>
              </Grid>

              {/* Composer + Progress */}
              <Grid item xs={12} md={7}>
                <Stack spacing={1.5}>
                  <TextField
                    fullWidth
                    multiline
                    rows={4}
                    label="Bulk Message Text (use {name} to personalize)"
                    value={bulkMessage}
                    disabled={bulkRunning}
                    onChange={(e) => setBulkMessage(e.target.value)}
                  />

                  <Stack direction="row" spacing={1.25} alignItems="center" flexWrap="wrap" useFlexGap>
                    <Button
                      component="label"
                      size="small"
                      variant="outlined"
                      disabled={bulkRunning}
                      startIcon={<AttachIcon />}
                      sx={{ textTransform: 'none', fontWeight: 700, borderRadius: 2 }}
                    >
                      {bulkImageName ? `Image: ${bulkImageName}` : 'Attach Image (Optional)'}
                      <input type="file" hidden accept="image/*" onChange={handleBulkImagePick} />
                    </Button>
                    {bulkImageDataUrl && (
                      <Button
                        size="small"
                        color="error"
                        disabled={bulkRunning}
                        onClick={() => { setBulkImageDataUrl(''); setBulkImageName(''); }}
                        sx={{ textTransform: 'none' }}
                      >
                        Remove Image
                      </Button>
                    )}

                    <Box sx={{ flex: 1 }} />

                    {bulkRunning ? (
                      <Button
                        variant="contained"
                        color="error"
                        onClick={handleStopBulk}
                        startIcon={<StopIcon />}
                        sx={{ textTransform: 'none', fontWeight: 800, borderRadius: 2, px: 3 }}
                      >
                        Stop Sending
                      </Button>
                    ) : (
                      <Button
                        variant="contained"
                        disabled={selectedIds.size === 0 || !waConfig.is_enabled}
                        onClick={handleStartBulkSend}
                        startIcon={<SendIcon />}
                        sx={{ bgcolor: '#16a34a', '&:hover': { bgcolor: '#15803d' }, textTransform: 'none', fontWeight: 800, borderRadius: 2, px: 3 }}
                      >
                        Start Anti-Ban Bulk Send ({selectedIds.size})
                      </Button>
                    )}
                  </Stack>

                  {(bulkRunning || bulkProgress.total > 0) && (
                    <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: '#f8fafc', border: '1px solid #e2e8f0' }}>
                      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 0.75 }}>
                        <Typography sx={{ fontSize: '0.8rem', fontWeight: 700, color: '#0f172a' }}>
                          {bulkStatusText || 'Ready'}
                        </Typography>
                        <Typography sx={{ fontSize: '0.78rem', fontWeight: 800, color: '#15803d' }}>
                          {bulkProgress.done}/{bulkProgress.total} (Sent: {bulkProgress.sent} · Failed: {bulkProgress.failed})
                        </Typography>
                      </Stack>
                      <LinearProgress
                        variant="determinate"
                        value={bulkProgress.total > 0 ? Math.round((bulkProgress.done / bulkProgress.total) * 100) : 0}
                        sx={{ height: 8, borderRadius: 4 }}
                      />
                    </Box>
                  )}

                  {bulkLogs.length > 0 && (
                    <Box sx={{ maxHeight: 140, overflowY: 'auto', border: '1px solid #e2e8f0', borderRadius: 2, p: 1, bgcolor: '#ffffff' }}>
                      {bulkLogs.map((item, idx) => (
                        <Typography
                          key={`${item.phone}-${idx}`}
                          sx={{ fontSize: '0.74rem', color: item.ok ? '#15803d' : '#dc2626', fontFamily: 'monospace', py: 0.25 }}
                        >
                          {item.ok ? '✓' : '✗'} {item.name} ({item.phone}): {item.msg}
                        </Typography>
                      ))}
                    </Box>
                  )}
                </Stack>
              </Grid>
            </Grid>
          </Card>
        </Grid>
      </Grid>

      {/* Auto-Polling QR Code Dialog */}
      <Dialog open={qrDialogOpen} onClose={() => setQrDialogOpen(false)} maxWidth="xs" fullWidth PaperProps={{ sx: { borderRadius: 3 } }}>
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontWeight: 800 }}>
          <Stack direction="row" alignItems="center" spacing={1}>
            <WhatsAppIcon sx={{ color: '#16a34a' }} />
            <span>Link WhatsApp (Scan QR)</span>
          </Stack>
          <IconButton size="small" onClick={() => setQrDialogOpen(false)}>
            <CloseIcon fontSize="small" />
          </IconButton>
        </DialogTitle>
        <DialogContent sx={{ textAlign: 'center', py: 2 }}>
          {qrState.type === 'qrCode' && qrState.dataUrl ? (
            <Stack spacing={1.5} alignItems="center">
              <Box
                component="img"
                src={qrState.dataUrl}
                alt="WhatsApp Link QR Code"
                sx={{ width: 260, height: 260, borderRadius: 2, border: '2px solid #e2e8f0', p: 1, bgcolor: '#fff' }}
              />
              <Typography sx={{ fontSize: '0.82rem', color: '#475569' }}>{qrState.message}</Typography>
              <Chip size="small" label="Auto-checking every 2.5s until connected…" color="info" variant="outlined" />
            </Stack>
          ) : qrState.type === 'alreadyLogged' ? (
            <Alert severity="success" sx={{ borderRadius: 2 }}>
              {qrState.message || 'WhatsApp is already connected!'}
            </Alert>
          ) : qrState.type === 'error' ? (
            <Alert severity="error" sx={{ borderRadius: 2, textAlign: 'left' }}>
              {qrState.message}
            </Alert>
          ) : (
            <Stack spacing={1.5} alignItems="center" sx={{ py: 4 }}>
              <CircularProgress color="success" />
              <Typography sx={{ fontSize: '0.85rem', color: '#64748b' }}>{qrState.message || 'Generating QR code…'}</Typography>
            </Stack>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 2.5, pb: 2 }}>
          <Button onClick={() => setQrDialogOpen(false)} sx={{ textTransform: 'none', fontWeight: 700 }}>
            Close
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
