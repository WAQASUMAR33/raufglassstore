import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { prisma as rootPrisma } from '@/lib/prisma';
import { formatWhatsAppPhone } from '@/lib/whatsapp-local';

const DEFAULT_CAPTION =
  'Assalam-o-Alaikum, here is your bill from Zain Traders Mandi Bahauddin. Thank you for your business! Ph: 0302-2133218, 0347-7743218';
const DEFAULT_LOCAL_BRIDGE_URL = 'http://127.0.0.1:3778';

function sanitizeLocalBridgeUrl(url) {
  const cleaned = String(url || '').trim().replace(/\/+$/, '');
  if (!cleaned || /green-?api\.com/i.test(cleaned) || /ultramsg\.com/i.test(cleaned)) {
    return DEFAULT_LOCAL_BRIDGE_URL;
  }
  return cleaned;
}

// ─── Single Shared HTTP/HTTPS Keep-Alive Clients (Prevents TCP Socket Exhaustion) ──
const sharedHttpAgent = new http.Agent({
  keepAlive: true,
  keepAliveMsecs: 15_000,
  maxSockets: 16,
  maxFreeSockets: 8,
});

const sharedHttpsAgent = new https.Agent({
  keepAlive: true,
  keepAliveMsecs: 15_000,
  maxSockets: 16,
  maxFreeSockets: 8,
});

/**
 * Pooled HTTP request helper using the shared keep-alive agent.
 */
function pooledRequest(targetUrl, { method = 'GET', headers = {}, body = null, timeoutMs = 45_000 } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(targetUrl);
    const isHttps = u.protocol === 'https:';
    const lib = isHttps ? https : http;
    const reqHeaders = { ...headers };
    let bodyBuf = null;
    if (body !== null && body !== undefined) {
      bodyBuf = Buffer.isBuffer(body) ? body : Buffer.from(String(body), 'utf8');
      if (!reqHeaders['Content-Length'] && !reqHeaders['content-length']) {
        reqHeaders['Content-Length'] = bodyBuf.length;
      }
    }

    const req = lib.request(
      {
        protocol: u.protocol,
        hostname: u.hostname,
        port: u.port || (isHttps ? 443 : 80),
        path: `${u.pathname}${u.search}`,
        method,
        headers: reqHeaders,
        agent: isHttps ? sharedHttpsAgent : sharedHttpAgent,
        timeout: timeoutMs,
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          resolve({
            ok: res.statusCode >= 200 && res.statusCode < 300,
            status: res.statusCode || 0,
            headers: res.headers,
            text,
          });
        });
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error(`Request timed out after ${timeoutMs}ms (${targetUrl})`));
    });
    req.on('error', reject);

    if (bodyBuf) req.write(bodyBuf);
    req.end();
  });
}

function buildMultipartPayload(fields = {}, file = null) {
  const boundary = `----RaufGlassWA${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const chunks = [];

  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined || value === null) continue;
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${key}"\r\n\r\n${String(value)}\r\n`,
        'utf8'
      )
    );
  }

  if (file && file.buffer) {
    const safeName = String(file.fileName || 'bill-receipt.png').replace(/["\r\n]/g, '_');
    const mime = file.mimeType || 'image/png';
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${safeName}"\r\nContent-Type: ${mime}\r\n\r\n`,
        'utf8'
      )
    );
    chunks.push(file.buffer);
    chunks.push(Buffer.from('\r\n', 'utf8'));
  }

  chunks.push(Buffer.from(`--${boundary}--\r\n`, 'utf8'));
  return {
    boundary,
    body: Buffer.concat(chunks),
    contentType: `multipart/form-data; boundary=${boundary}`,
  };
}

// ─── Auto-Launch Local WhatsApp Bridge Host (Windows / Local Machine) ─────────
let lastAutoLaunchAt = 0;

function isLoopbackUrl(urlStr) {
  try {
    const u = new URL(urlStr);
    return u.hostname === '127.0.0.1' || u.hostname === 'localhost' || u.hostname === '::1';
  } catch {
    return false;
  }
}

export async function ensureLocalWhatsAppBridgeRunning(bridgeUrl = DEFAULT_LOCAL_BRIDGE_URL) {
  const cleanUrl = (bridgeUrl || DEFAULT_LOCAL_BRIDGE_URL).trim().replace(/\/+$/, '');
  if (!isLoopbackUrl(cleanUrl)) return false;

  // Quick health check (<150ms when already running)
  try {
    const res = await pooledRequest(`${cleanUrl}/health`, { method: 'GET', timeoutMs: 1200 });
    if (res.ok) return true;
  } catch {
    /* not running yet — try auto-launch on local machine */
  }

  // Never try to spawn local executables inside Vercel / serverless environments
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return false;
  }

  const now = Date.now();
  if (now - lastAutoLaunchAt < 8_000) {
    return false;
  }
  lastAutoLaunchAt = now;

  try {
    const bridgeDir = path.join(process.cwd(), 'whatsapp-bridge');
    const hostExe = path.join(bridgeDir, 'WhatsAppBridgeHost.exe');
    const serverJs = path.join(bridgeDir, 'server.js');

    if (process.platform === 'win32' && fs.existsSync(hostExe)) {
      const child = spawn(hostExe, [], {
        cwd: bridgeDir,
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      });
      child.unref();
    } else if (fs.existsSync(serverJs)) {
      const child = spawn(process.execPath, [serverJs], {
        cwd: bridgeDir,
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
        env: { ...process.env, NODE_SKIP_PLATFORM_CHECK: '1' },
      });
      child.unref();
    } else {
      return false;
    }

    // Wait briefly (up to 2.4s) for port 3777 to accept connections
    for (let i = 0; i < 8; i++) {
      await new Promise((r) => setTimeout(r, 300));
      try {
        const res = await pooledRequest(`${cleanUrl}/health`, { method: 'GET', timeoutMs: 800 });
        if (res.ok) return true;
      } catch { /* keep polling */ }
    }
  } catch (err) {
    console.warn('[WhatsApp] Auto-launch bridge skipped:', err?.message);
  }
  return false;
}

// ─── Database Schema & Settings ───────────────────────────────────────────────
let schemaReady = false;

export async function ensureWhatsAppSettingsTable(db) {
  if (schemaReady) return;
  const client = db ?? rootPrisma;
  try {
    await client.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS whatsapp_settings (
        id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        branch_id INT NOT NULL DEFAULT 1,
        provider_mode VARCHAR(32) NOT NULL DEFAULT 'LOCAL_FREE',
        api_provider VARCHAR(32) NOT NULL DEFAULT 'local-free',
        api_url VARCHAR(255) NOT NULL DEFAULT 'http://127.0.0.1:3778',
        media_url VARCHAR(255) NULL,
        default_country_code VARCHAR(10) NOT NULL DEFAULT '92',
        instance_id VARCHAR(128) NULL,
        api_token VARCHAR(255) NULL,
        is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
        auto_send_on_sale BOOLEAN NOT NULL DEFAULT TRUE,
        auto_send_bill BOOLEAN NOT NULL DEFAULT TRUE,
        custom_caption TEXT NULL,
        bill_caption TEXT NULL,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_wa_branch (branch_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    const cols = await client.$queryRawUnsafe('SHOW COLUMNS FROM whatsapp_settings');
    const existing = new Set((cols || []).map((c) => String(c.Field || '').toLowerCase()));

    const addCols = [
      ['provider_mode', "VARCHAR(32) NOT NULL DEFAULT 'LOCAL_FREE'"],
      ['api_url', "VARCHAR(255) NOT NULL DEFAULT 'http://127.0.0.1:3778'"],
      ['media_url', 'VARCHAR(255) NULL'],
      ['default_country_code', "VARCHAR(10) NOT NULL DEFAULT '92'"],
      ['auto_send_bill', 'TINYINT(1) NOT NULL DEFAULT 1'],
      ['bill_caption', 'TEXT NULL'],
    ];

    for (const [colName, colDef] of addCols) {
      if (!existing.has(colName)) {
        try {
          await client.$executeRawUnsafe(`ALTER TABLE whatsapp_settings ADD COLUMN \`${colName}\` ${colDef}`);
        } catch { /* ignore concurrent DDL */ }
      }
    }

    // Seed default LOCAL_FREE row (id=1, branch_id=1) ONLY if table is completely empty
    const countRows = await client.$queryRawUnsafe('SELECT COUNT(*) AS cnt FROM whatsapp_settings');
    if (Number(countRows?.[0]?.cnt || 0) === 0) {
      await client.$executeRawUnsafe(
        `INSERT IGNORE INTO whatsapp_settings (
          id, branch_id, provider_mode, api_provider, api_url, media_url, default_country_code,
          is_enabled, auto_send_on_sale, auto_send_bill, custom_caption, bill_caption
        ) VALUES (1, 1, 'LOCAL_FREE', 'local-free', ?, ?, '92', 1, 1, 1, ?, ?)`,
        DEFAULT_LOCAL_BRIDGE_URL,
        DEFAULT_LOCAL_BRIDGE_URL,
        DEFAULT_CAPTION,
        DEFAULT_CAPTION
      );
    }

    schemaReady = true;
  } catch (err) {
    console.error('Error ensuring whatsapp_settings table:', err);
  }
}

export function normalizeProviderMode(apiProvider, providerMode) {
  const raw = String(providerMode || apiProvider || 'local-free').trim().toLowerCase();
  if (raw === 'local_free' || raw === 'local-free' || raw === 'baileys' || raw === 'local') {
    return { api_provider: 'local-free', provider_mode: 'LOCAL_FREE' };
  }
  if (raw === 'ultramsg') {
    return { api_provider: 'ultramsg', provider_mode: 'ULTRAMSG' };
  }
  return { api_provider: 'green-api', provider_mode: 'GREEN_API' };
}

export async function getWhatsAppSettings(db) {
  await ensureWhatsAppSettingsTable(db);
  const client = db ?? rootPrisma;

  try {
    const rows = await client.$queryRawUnsafe(`
      SELECT * FROM whatsapp_settings WHERE branch_id = 1 ORDER BY id ASC LIMIT 1
    `);

    if (rows && rows.length > 0) {
      const r = rows[0];
      const { api_provider, provider_mode } = normalizeProviderMode(r.api_provider, r.provider_mode);
      const defaultUrl = api_provider === 'local-free' ? DEFAULT_LOCAL_BRIDGE_URL : 'https://api.green-api.com';
      const caption = r.bill_caption || r.custom_caption || DEFAULT_CAPTION;
      const autoSend = r.auto_send_bill != null ? Boolean(r.auto_send_bill) : Boolean(r.auto_send_on_sale);

      const rawApiUrl = r.api_url || process.env.WHATSAPP_API_URL || defaultUrl;
      const safeApiUrl = api_provider === 'local-free' ? sanitizeLocalBridgeUrl(rawApiUrl) : rawApiUrl;
      const safeMediaUrl = api_provider === 'local-free' ? sanitizeLocalBridgeUrl(r.media_url || safeApiUrl) : (r.media_url || safeApiUrl);

      return {
        is_enabled: Boolean(r.is_enabled),
        provider_mode,
        api_provider,
        api_url: safeApiUrl,
        media_url: safeMediaUrl,
        default_country_code: String(r.default_country_code || '92').replace(/\D/g, '') || '92',
        instance_id: r.instance_id || process.env.WHATSAPP_INSTANCE_ID || '',
        api_token: r.api_token || process.env.WHATSAPP_API_TOKEN || '',
        auto_send_on_sale: autoSend,
        auto_send_bill: autoSend,
        custom_caption: caption,
        bill_caption: caption,
      };
    }
  } catch (err) {
    console.error('Error fetching whatsapp_settings from DB:', err);
  }

  return {
    is_enabled: true,
    provider_mode: 'LOCAL_FREE',
    api_provider: 'local-free',
    api_url: process.env.WHATSAPP_API_URL || DEFAULT_LOCAL_BRIDGE_URL,
    media_url: process.env.WHATSAPP_API_URL || DEFAULT_LOCAL_BRIDGE_URL,
    default_country_code: '92',
    instance_id: process.env.WHATSAPP_INSTANCE_ID || '',
    api_token: process.env.WHATSAPP_API_TOKEN || '',
    auto_send_on_sale: true,
    auto_send_bill: true,
    custom_caption: DEFAULT_CAPTION,
    bill_caption: DEFAULT_CAPTION,
  };
}

export async function saveWhatsAppSettings(db, settings) {
  await ensureWhatsAppSettingsTable(db);
  const client = db ?? rootPrisma;

  const { api_provider, provider_mode } = normalizeProviderMode(settings.api_provider, settings.provider_mode);
  const defaultUrl = api_provider === 'local-free' ? DEFAULT_LOCAL_BRIDGE_URL : 'https://api.green-api.com';
  const rawApiUrl = String(settings.api_url || defaultUrl).trim() || defaultUrl;
  const apiUrl = api_provider === 'local-free' ? sanitizeLocalBridgeUrl(rawApiUrl) : rawApiUrl;
  const mediaUrl = api_provider === 'local-free'
    ? sanitizeLocalBridgeUrl(settings.media_url || apiUrl)
    : (String(settings.media_url || apiUrl).trim() || apiUrl);
  const countryCode = String(settings.default_country_code || '92').replace(/\D/g, '') || '92';
  const instanceId = String(settings.instance_id || '').trim();
  const apiToken = String(settings.api_token || '').trim();
  const isEnabled = Boolean(settings.is_enabled);
  const autoSend = settings.auto_send_bill !== undefined
    ? Boolean(settings.auto_send_bill)
    : Boolean(settings.auto_send_on_sale);
  const caption = String(settings.bill_caption ?? settings.custom_caption ?? DEFAULT_CAPTION).trim();

  await client.$executeRawUnsafe(
    `INSERT INTO whatsapp_settings (
      branch_id, provider_mode, api_provider, api_url, media_url, default_country_code,
      instance_id, api_token, is_enabled, auto_send_on_sale, auto_send_bill, custom_caption, bill_caption
    ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE
      provider_mode = VALUES(provider_mode),
      api_provider = VALUES(api_provider),
      api_url = VALUES(api_url),
      media_url = VALUES(media_url),
      default_country_code = VALUES(default_country_code),
      instance_id = VALUES(instance_id),
      api_token = VALUES(api_token),
      is_enabled = VALUES(is_enabled),
      auto_send_on_sale = VALUES(auto_send_on_sale),
      auto_send_bill = VALUES(auto_send_bill),
      custom_caption = VALUES(custom_caption),
      bill_caption = VALUES(bill_caption)`,
    provider_mode,
    api_provider,
    apiUrl,
    mediaUrl,
    countryCode,
    instanceId,
    apiToken,
    isEnabled ? 1 : 0,
    autoSend ? 1 : 0,
    autoSend ? 1 : 0,
    caption,
    caption
  );

  return { success: true };
}

// ─── Phone Formatting Helper (Honors Configured Country Code) ─────────────────
function formatPhoneWithCountryCode(phone, countryCode = '92') {
  if (!phone) return null;
  const cc = String(countryCode || '92').replace(/\D/g, '') || '92';
  if (cc === '92') {
    const pk = formatWhatsAppPhone(phone);
    if (pk) return pk;
  }
  let digits = String(phone).replace(/\D/g, '');
  if (!digits) return null;
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = `${cc}${digits.slice(1)}`;
  else if (digits.length === 10 && !digits.startsWith(cc)) digits = `${cc}${digits}`;
  if (digits.length < 10) return null;
  return digits;
}

function parseJsonSafe(rawText) {
  try {
    return rawText ? JSON.parse(rawText) : {};
  } catch {
    return { raw: rawText };
  }
}

async function parseGreenApiResponse(res, fallbackLabel = 'Green-API request failed') {
  const rawText = typeof res.text === 'function' ? await res.text() : String(res.text || '');
  const data = parseJsonSafe(rawText);

  if (res.status === 466) {
    const allowed = Array.isArray(data?.correspondentsStatus?.description)
      ? ` Allowed chats: ${data.correspondentsStatus.description.join(', ')}`
      : '';
    throw new Error(
      `Green-API Free Plan limit (HTTP 466): Free Developer plan only allows sending to 3 whitelisted numbers. Switch to "100% Free Local Baileys Bridge" or upgrade Green-API.${allowed}`
    );
  }

  if (!res.ok || data.error) {
    const detail =
      data?.error?.message ||
      (typeof data?.error === 'string' ? data.error : null) ||
      data?.message ||
      data?.correspondentsStatus?.status ||
      data?.invokeStatus?.description ||
      (data?.raw ? String(data.raw).slice(0, 180) : null) ||
      `${fallbackLabel} (HTTP ${res.status})`;
    throw new Error(detail);
  }

  return data;
}

// ─── Local Free Bridge Helpers (QR / Logout) ──────────────────────────────────
export async function getLocalWhatsAppQr(db) {
  const settings = await getWhatsAppSettings(db);
  const bridgeUrl = (settings.api_url || DEFAULT_LOCAL_BRIDGE_URL).trim().replace(/\/+$/, '');
  await ensureLocalWhatsAppBridgeRunning(bridgeUrl);

  const res = await pooledRequest(`${bridgeUrl}/qr`, { method: 'GET', timeoutMs: 10_000 });
  const data = parseJsonSafe(res.text);
  if (!res.ok) {
    throw new Error(data.error || `Failed to fetch QR from bridge (HTTP ${res.status})`);
  }
  return data;
}

export async function logoutLocalWhatsApp(db) {
  const settings = await getWhatsAppSettings(db);
  const bridgeUrl = (settings.api_url || DEFAULT_LOCAL_BRIDGE_URL).trim().replace(/\/+$/, '');
  await ensureLocalWhatsAppBridgeRunning(bridgeUrl);

  const res = await pooledRequest(`${bridgeUrl}/logout`, { method: 'POST', timeoutMs: 15_000 });
  const data = parseJsonSafe(res.text);
  if (!res.ok) {
    throw new Error(data.error || `Failed to unlink WhatsApp (HTTP ${res.status})`);
  }
  return data;
}

// ─── Send Image / Bill Receipt ────────────────────────────────────────────────
export async function sendWhatsAppImageMessage(
  { to, image, caption = '', fileName = 'bill-receipt.png', isBulk = false },
  db
) {
  const settings = await getWhatsAppSettings(db);
  const provider = (settings.api_provider || 'local-free').toLowerCase();
  const formattedPhone = formatPhoneWithCountryCode(to, settings.default_country_code);
  if (!formattedPhone) {
    throw new Error(`Invalid recipient phone number: ${to}`);
  }

  // Decode base64 / data URL into Buffer
  const decodeImageBuffer = () => {
    let buffer;
    let contentType = 'image/png';
    let resolvedFileName = fileName || 'bill-receipt.png';

    if (Buffer.isBuffer(image)) {
      buffer = image;
    } else if (typeof image === 'string' && image.startsWith('data:')) {
      const matches = image.match(/^data:([A-Za-z0-9\-+\/]+);base64,(.+)$/);
      if (matches && matches.length === 3) {
        contentType = matches[1];
        buffer = Buffer.from(matches[2], 'base64');
        const ext = contentType.includes('jpeg') ? 'jpg' : (contentType.split('/')[1] || 'png');
        resolvedFileName = `bill-receipt.${ext}`;
      } else {
        buffer = Buffer.from(image.replace(/^data:[^;]+;base64,/, ''), 'base64');
      }
    } else {
      buffer = Buffer.from(String(image || ''), 'base64');
    }
    return { buffer, contentType, fileName: resolvedFileName };
  };

  // 1. 100% FREE LOCAL BAILEYS BRIDGE
  if (provider === 'local-free') {
    if (!settings.is_enabled) {
      throw new Error('WhatsApp Automation is disabled in Settings.');
    }
    const bridgeUrl = (settings.api_url || DEFAULT_LOCAL_BRIDGE_URL).trim().replace(/\/+$/, '');
    await ensureLocalWhatsAppBridgeRunning(bridgeUrl);

    const decoded = decodeImageBuffer();
    const mp = buildMultipartPayload(
      {
        chatId: formattedPhone,
        caption: caption || '',
        isBulk: isBulk ? 'true' : 'false',
        countryCode: settings.default_country_code || '92',
      },
      {
        buffer: decoded.buffer,
        fileName: decoded.fileName,
        mimeType: decoded.contentType,
      }
    );

    const res = await pooledRequest(`${bridgeUrl}/sendFileByUpload`, {
      method: 'POST',
      headers: { 'Content-Type': mp.contentType },
      body: mp.body,
      timeoutMs: 60_000,
    });
    const data = parseJsonSafe(res.text);
    if (!res.ok || data.ok === false || data.error) {
      throw new Error(data.error || data.message || `Local WhatsApp Bridge error (HTTP ${res.status})`);
    }
    return {
      success: true,
      messageId: data.idMessage || 'sent',
      phone: formattedPhone,
      provider: 'local-free',
      antiBan: data.antiBan,
    };
  }

  // 2. GREEN-API Engine
  if (!settings.is_enabled || !settings.instance_id || !settings.api_token) {
    throw new Error('WhatsApp Gateway is not enabled or credentials are missing.');
  }

  const instanceId = settings.instance_id.trim();
  const token = settings.api_token.trim();
  const cleanApiUrl = (settings.api_url || 'https://api.green-api.com').trim().replace(/\/+$/, '');

  if (provider === 'green-api') {
    const chatId = `${formattedPhone}@c.us`;

    if (typeof image === 'string' && (image.startsWith('http://') || image.startsWith('https://'))) {
      const url = `${cleanApiUrl}/waInstance${instanceId}/sendFileByUrl/${token}`;
      const res = await pooledRequest(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chatId,
          urlFile: image,
          fileName: 'bill-receipt.png',
          caption: caption || '',
        }),
      });
      const data = await parseGreenApiResponse(res, 'Failed to send WhatsApp image via Green-API');
      return { success: true, messageId: data.idMessage || 'sent', phone: formattedPhone, provider: 'green-api' };
    }

    const decoded = decodeImageBuffer();
    const mp = buildMultipartPayload(
      { chatId, caption: caption || '' },
      { buffer: decoded.buffer, fileName: decoded.fileName, mimeType: decoded.contentType }
    );
    const url = `${cleanApiUrl}/waInstance${instanceId}/sendFileByUpload/${token}`;
    const res = await pooledRequest(url, {
      method: 'POST',
      headers: { 'Content-Type': mp.contentType },
      body: mp.body,
    });
    const data = await parseGreenApiResponse(res, 'Failed to send WhatsApp image via Green-API');
    return { success: true, messageId: data.idMessage || 'sent', phone: formattedPhone, provider: 'green-api' };
  }

  // 3. ULTRAMSG Engine (Legacy fallback)
  const url = `https://api.ultramsg.com/${instanceId}/messages/image`;
  const payload = new URLSearchParams();
  payload.append('token', token);
  payload.append('to', formattedPhone);
  payload.append('image', image);
  if (caption) payload.append('caption', caption);

  const res = await pooledRequest(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: payload.toString(),
  });
  const data = parseJsonSafe(res.text);
  if (!res.ok || data.error) {
    throw new Error(data.error?.message || data.error || data.message || 'Failed to send WhatsApp image via UltraMsg');
  }

  return { success: true, messageId: data.id || data.message_id || 'sent', phone: formattedPhone, provider: 'ultramsg' };
}

// ─── Send Plain Text Message ──────────────────────────────────────────────────
export async function sendWhatsAppTextMessage({ to, text, isBulk = false }, db) {
  const settings = await getWhatsAppSettings(db);
  const provider = (settings.api_provider || 'local-free').toLowerCase();
  const formattedPhone = formatPhoneWithCountryCode(to, settings.default_country_code);
  if (!formattedPhone) {
    throw new Error(`Invalid recipient phone number: ${to}`);
  }

  // 1. 100% FREE LOCAL BAILEYS BRIDGE
  if (provider === 'local-free') {
    if (!settings.is_enabled) {
      throw new Error('WhatsApp Automation is disabled in Settings.');
    }
    const bridgeUrl = (settings.api_url || DEFAULT_LOCAL_BRIDGE_URL).trim().replace(/\/+$/, '');
    await ensureLocalWhatsAppBridgeRunning(bridgeUrl);

    const res = await pooledRequest(`${bridgeUrl}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chatId: formattedPhone,
        message: text,
        isBulk: Boolean(isBulk),
        countryCode: settings.default_country_code || '92',
      }),
      timeoutMs: 45_000,
    });
    const data = parseJsonSafe(res.text);
    if (!res.ok || data.ok === false || data.error) {
      throw new Error(data.error || data.message || `Local WhatsApp Bridge error (HTTP ${res.status})`);
    }
    return {
      success: true,
      messageId: data.idMessage || 'sent',
      phone: formattedPhone,
      provider: 'local-free',
      antiBan: data.antiBan,
    };
  }

  // 2. GREEN-API Engine
  if (!settings.is_enabled || !settings.instance_id || !settings.api_token) {
    throw new Error('WhatsApp Gateway is not enabled or credentials are missing.');
  }

  const instanceId = settings.instance_id.trim();
  const token = settings.api_token.trim();
  const cleanApiUrl = (settings.api_url || 'https://api.green-api.com').trim().replace(/\/+$/, '');

  if (provider === 'green-api') {
    const url = `${cleanApiUrl}/waInstance${instanceId}/sendMessage/${token}`;
    const res = await pooledRequest(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chatId: `${formattedPhone}@c.us`, message: text }),
    });
    const data = await parseGreenApiResponse(res, 'Failed to send WhatsApp message via Green-API');
    return { success: true, messageId: data.idMessage || 'sent', phone: formattedPhone, provider: 'green-api' };
  }

  // 3. ULTRAMSG Engine (Legacy fallback)
  const url = `https://api.ultramsg.com/${instanceId}/messages/chat`;
  const payload = new URLSearchParams();
  payload.append('token', token);
  payload.append('to', formattedPhone);
  payload.append('body', text);

  const res = await pooledRequest(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: payload.toString(),
  });
  const data = parseJsonSafe(res.text);
  if (!res.ok || data.error) {
    throw new Error(data.error?.message || data.error || 'Failed to send WhatsApp message via UltraMsg');
  }
  return { success: true, messageId: data.id || data.message_id || 'sent', phone: formattedPhone, provider: 'ultramsg' };
}

// ─── Check Gateway Connection Status ──────────────────────────────────────────
export async function checkWhatsAppConnection(db) {
  const settings = await getWhatsAppSettings(db);
  const provider = (settings.api_provider || 'local-free').toLowerCase();

  if (provider === 'local-free') {
    const bridgeUrl = (settings.api_url || DEFAULT_LOCAL_BRIDGE_URL).trim().replace(/\/+$/, '');
    try {
      await ensureLocalWhatsAppBridgeRunning(bridgeUrl);
      const res = await pooledRequest(`${bridgeUrl}/state`, { method: 'GET', timeoutMs: 3500 });
      const data = parseJsonSafe(res.text);
      const bridgeState = data.state || data.stateInstance;
      if (res.ok && (data.ok || bridgeState)) {
        const connected = bridgeState === 'authorized';
        return {
          connected,
          state: bridgeState || 'starting',
          phone: data.phone || null,
          qrAvailable: Boolean(data.qrAvailable),
          antiBan: data.antiBan || null,
          message: connected
            ? `Connected (+${data.phone || 'linked'})`
            : bridgeState === 'notAuthorized'
              ? 'Bridge Running — Scan QR Code to Link WhatsApp'
              : 'Bridge Starting…',
          provider: 'local-free',
        };
      }
      return {
        connected: false,
        state: 'offline',
        message: data.error || `Local bridge returned HTTP ${res.status}`,
        provider: 'local-free',
      };
    } catch (err) {
      return {
        connected: false,
        state: 'offline',
        message: isLoopbackUrl(bridgeUrl) && (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME)
          ? 'Browser-local bridge (checked directly from your PC)'
          : `Local bridge offline at ${bridgeUrl}. Start WhatsAppBridgeHost.exe`,
        browserLocal: isLoopbackUrl(bridgeUrl),
        provider: 'local-free',
      };
    }
  }

  if (!settings.instance_id || !settings.api_token) {
    return { connected: false, message: 'Instance ID or Token missing', provider };
  }

  const instanceId = settings.instance_id.trim();
  const token = settings.api_token.trim();
  const cleanApiUrl = (settings.api_url || 'https://api.green-api.com').trim().replace(/\/+$/, '');

  try {
    if (provider === 'green-api') {
      const url = `${cleanApiUrl}/waInstance${instanceId}/getStateInstance/${token}`;
      const res = await pooledRequest(url, { method: 'GET', timeoutMs: 8000 });
      const data = parseJsonSafe(res.text);
      if (res.ok && data.stateInstance === 'authorized') {
        return { connected: true, status: data, message: 'Connected (Authorized)', provider: 'green-api' };
      }
      const stateDesc = data.stateInstance
        ? (data.stateInstance === 'notAuthorized' ? 'Not Authorized (Please scan QR in Green-API)' : data.stateInstance)
        : (data.message || 'Connection failed');
      return { connected: false, message: stateDesc, details: data, provider: 'green-api' };
    }

    const url = `https://api.ultramsg.com/${instanceId}/instance/status?token=${token}`;
    const res = await pooledRequest(url, { method: 'GET', timeoutMs: 8000 });
    const data = parseJsonSafe(res.text);
    if (res.ok && data.status?.account_status === 'authenticated') {
      return { connected: true, status: data.status, provider: 'ultramsg' };
    }
    return {
      connected: false,
      message: data.status?.account_status || data.error || 'Not authenticated',
      details: data,
      provider: 'ultramsg',
    };
  } catch (err) {
    return { connected: false, message: err.message, provider };
  }
}
