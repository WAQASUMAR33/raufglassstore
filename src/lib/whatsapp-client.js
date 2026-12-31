/**
 * Smart browser-side WhatsApp transport client.
 *
 * When provider is `local-free` (LOCAL_FREE) pointing to 127.0.0.1 / localhost:
 * - If the app is hosted remotely (e.g. Vercel), the user's browser talks DIRECTLY
 *   to their local `http://127.0.0.1:3777` Baileys bridge (CORS + Private Network Access enabled).
 * - If running locally (localhost / Electron), it tries the local Next.js API route first
 *   (which can auto-launch WhatsAppBridgeHost.exe!) and also supports direct loopback calls.
 * For cloud providers (green-api / ultramsg), it always routes through `/api/whatsapp/*`.
 */

function cleanBaseUrl(url) {
  const cleaned = String(url || 'http://127.0.0.1:3778').trim().replace(/\/+$/, '');
  if (!cleaned || /\.vercel\.app/i.test(cleaned)) return 'http://127.0.0.1:3778';
  return cleaned;
}

export function isLocalBridgeProvider(settings) {
  const p = String(settings?.api_provider || settings?.provider_mode || '').toLowerCase();
  return p === 'local-free' || p === 'local_free' || p === 'baileys';
}

export function isLoopbackBridgeUrl(url) {
  try {
    const u = new URL(cleanBaseUrl(url));
    return u.hostname === '127.0.0.1' || u.hostname === 'localhost' || u.hostname === '::1';
  } catch {
    return false;
  }
}

function isRemoteWebHost() {
  if (typeof window === 'undefined') return false;
  const h = window.location.hostname;
  return h !== 'localhost' && h !== '127.0.0.1' && h !== '::1';
}

function shouldCallBridgeDirectly(settings) {
  return isLocalBridgeProvider(settings) && isLoopbackBridgeUrl(settings?.api_url) && isRemoteWebHost();
}

function dataUrlToBlob(dataUrl, fallbackMime = 'image/png') {
  const m = String(dataUrl || '').match(/^data:([^;]+);base64,(.+)$/);
  const mime = m ? m[1] : fallbackMime;
  const b64 = m ? m[2] : String(dataUrl || '');
  const binStr = atob(b64);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
  return { blob: new Blob([bytes], { type: mime }), mime };
}

export async function checkWhatsAppBridgeStatus(settings) {
  if (shouldCallBridgeDirectly(settings)) {
    const base = cleanBaseUrl(settings?.api_url);
    try {
      const res = await fetch(`${base}/state`, { cache: 'no-store' });
      const data = await res.json();
      const connected = Boolean(res.ok && data?.state === 'authorized');
      return {
        connected,
        state: data?.state || 'offline',
        phone: data?.phone || null,
        qrAvailable: Boolean(data?.qrAvailable),
        antiBan: data?.antiBan || null,
        message: connected
          ? `Connected (+${data.phone || 'linked'})`
          : data?.state === 'notAuthorized'
            ? 'Bridge Running — Scan QR Code to Link WhatsApp'
            : 'Bridge Starting…',
        provider: 'local-free',
      };
    } catch {
      return {
        connected: false,
        state: 'offline',
        message: `Local WhatsApp Bridge not running on ${base}. Launch WhatsAppBridgeHost.exe on this PC.`,
        provider: 'local-free',
      };
    }
  }

  const res = await fetch('/api/whatsapp/test', { cache: 'no-store' });
  const data = await res.json();
  return data;
}

export async function fetchWhatsAppQrCode(settings) {
  if (shouldCallBridgeDirectly(settings)) {
    const base = cleanBaseUrl(settings?.api_url);
    const res = await fetch(`${base}/qr`, { cache: 'no-store' });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
    return data;
  }

  const res = await fetch('/api/whatsapp/qr', { cache: 'no-store' });
  const data = await res.json();
  if (!res.ok || data.success === false) {
    throw new Error(data?.error || `Failed to load QR (HTTP ${res.status})`);
  }
  return data;
}

export async function logoutWhatsAppBridge(settings) {
  if (shouldCallBridgeDirectly(settings)) {
    const base = cleanBaseUrl(settings?.api_url);
    const res = await fetch(`${base}/logout`, { method: 'POST' });
    const data = await res.json();
    if (!res.ok || data.ok === false) throw new Error(data?.error || `HTTP ${res.status}`);
    return data;
  }

  const res = await fetch('/api/whatsapp/logout', { method: 'POST' });
  const data = await res.json();
  if (!res.ok || data.success === false) {
    throw new Error(data?.error || `Failed to logout (HTTP ${res.status})`);
  }
  return data;
}

let _cachedSettings = null;
let _cachedSettingsAt = 0;

export async function getCachedWhatsAppSettings(force = false) {
  if (!force && _cachedSettings && Date.now() - _cachedSettingsAt < 60_000) {
    return _cachedSettings;
  }
  try {
    const res = await fetch('/api/whatsapp/settings', { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      if (data?.settings) {
        _cachedSettings = data.settings;
        _cachedSettingsAt = Date.now();
        return _cachedSettings;
      }
    }
  } catch {
    // fallback to default local bridge
  }
  return _cachedSettings || { api_provider: 'local-free', provider_mode: 'LOCAL_FREE', api_url: 'http://127.0.0.1:3778', default_country_code: '92' };
}

export async function sendWhatsAppMessageSmart({
  settings,
  phone,
  text,
  image,
  caption,
  fileName = 'bill-receipt.jpg',
  isBulk = false,
  billMeta = {},
}) {
  const effectiveSettings = settings || (await getCachedWhatsAppSettings());
  const countryCode = String(effectiveSettings?.default_country_code || '92').replace(/\D/g, '') || '92';

  if (shouldCallBridgeDirectly(effectiveSettings)) {
    const base = cleanBaseUrl(effectiveSettings?.api_url);
    if (image) {
      const { blob, mime } = dataUrlToBlob(image, 'image/jpeg');
      const ext = mime.includes('jpeg') ? 'jpg' : (mime.split('/')[1] || 'png');
      const fd = new FormData();
      fd.append('chatId', String(phone));
      fd.append('caption', caption || text || '');
      fd.append('isBulk', isBulk ? 'true' : 'false');
      fd.append('countryCode', countryCode);
      fd.append('file', blob, fileName || `bill-receipt.${ext}`);

      const res = await fetch(`${base}/sendFileByUpload`, { method: 'POST', body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false || data.error) {
        throw new Error(data?.error || `Local bridge upload failed (HTTP ${res.status})`);
      }
      return { success: true, ...data, provider: 'local-free' };
    }

    const res = await fetch(`${base}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chatId: String(phone),
        message: text || caption || '',
        isBulk: Boolean(isBulk),
        countryCode,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false || data.error) {
      throw new Error(data?.error || `Local bridge send failed (HTTP ${res.status})`);
    }
    return { success: true, ...data, provider: 'local-free' };
  }

  // Server-routed send (works on localhost / Electron / Green-API / UltraMsg)
  const res = await fetch('/api/whatsapp/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      phone,
      image: image || null,
      text: !image ? (text || caption || '') : undefined,
      caption: caption || text || '',
      fileName,
      isBulk: Boolean(isBulk),
      ...billMeta,
    }),
  });
  const raw = await res.text();
  let data = {};
  try {
    data = raw ? JSON.parse(raw) : {};
  } catch {
    data = { error: raw.slice(0, 180) || `HTTP ${res.status}` };
  }
  if (!res.ok || data.success === false) {
    throw new Error(data?.error || `Failed to send WhatsApp (HTTP ${res.status})`);
  }
  return data;
}

/**
 * Generates a crisp sample bill PNG data URL on the client for "Send Test Bill Image".
 */
export function generateSampleTestBillDataUrl() {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 420;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 640, 420);

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 640, 84);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText('ZAIN TRADERS — MANDI BAHAUDDIN', 28, 42);
  ctx.font = '14px sans-serif';
  ctx.fillStyle = '#cbd5e1';
  ctx.fillText('Ph: 0302-2133218, 0347-7743218  |  TEST BILL IMAGE', 28, 66);

  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(24, 104, 592, 232);

  ctx.fillStyle = '#1e293b';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('Invoice #TEST-001', 42, 138);
  ctx.font = '15px sans-serif';
  ctx.fillStyle = '#475569';
  ctx.fillText(`Date: ${new Date().toLocaleDateString('en-GB')}`, 440, 138);

  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(25, 156, 590, 34);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('Item', 42, 178);
  ctx.fillText('Qty (SqFt)', 340, 178);
  ctx.fillText('Amount', 515, 178);

  ctx.font = '15px sans-serif';
  ctx.fillStyle = '#334155';
  ctx.fillText('6mm Clear Tempered Glass (Sample)', 42, 222);
  ctx.fillText('10.00', 355, 222);
  ctx.fillText('Rs. 3,500', 510, 222);

  ctx.fillStyle = '#ecfdf5';
  ctx.fillRect(25, 278, 590, 56);
  ctx.fillStyle = '#065f46';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('Grand Total: Rs. 3,500', 42, 314);
  ctx.fillStyle = '#16a34a';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('FREE LOCAL BRIDGE OK ✓', 395, 314);

  ctx.fillStyle = '#64748b';
  ctx.font = '13px sans-serif';
  ctx.fillText('Sent via 100% Free Self-Hosted Local WhatsApp Baileys Bridge', 28, 378);

  return canvas.toDataURL('image/png');
}
