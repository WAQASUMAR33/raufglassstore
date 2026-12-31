// Startup polyfills for Node 18.x while remaining 100% compatible with Node 22/24/26+
import { webcrypto } from 'node:crypto';
try {
  if (!globalThis.crypto) {
    globalThis.crypto = webcrypto;
  }
} catch { /* ignore if read-only on newer Node */ }

try {
  if (typeof Promise.withResolvers !== 'function') {
    Promise.withResolvers = function withResolvers() {
      let resolve;
      let reject;
      const promise = new Promise((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    };
  }
} catch { /* ignore */ }

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

// ─── Configuration ────────────────────────────────────────────────────────────
const APP_FOLDER_NAME = process.env.WA_APP_NAME || 'RaufGlassStore';
const PORT = parseInt(process.env.WA_BRIDGE_PORT || '3777', 10);
const HOST = process.env.WA_BRIDGE_HOST || '0.0.0.0';
const DEFAULT_COUNTRY_CODE = String(process.env.WA_DEFAULT_COUNTRY_CODE || '92').replace(/\D/g, '') || '92';

const MIN_SEND_GAP_MS = Math.max(1000, parseInt(process.env.WA_MIN_SEND_GAP_MS || '2500', 10));
const MAX_BULK_PER_DAY = Math.max(1, parseInt(process.env.WA_MAX_BULK_PER_DAY || '150', 10));
const MAX_BULK_PER_HOUR = Math.max(1, parseInt(process.env.WA_MAX_BULK_PER_HOUR || '45', 10));
const MAX_TOTAL_PER_DAY = Math.max(1, parseInt(process.env.WA_MAX_TOTAL_PER_DAY || '350', 10));
const MAX_BODY_BYTES = 25 * 1024 * 1024; // 25 MB max upload

// ─── Persistent Machine Session Folder ────────────────────────────────────────
function resolvePersistentSessionDir() {
  if (process.env.WA_SESSION_DIR) {
    try {
      fs.mkdirSync(process.env.WA_SESSION_DIR, { recursive: true });
      return process.env.WA_SESSION_DIR;
    } catch { /* fall through */ }
  }

  const candidates = process.platform === 'win32'
    ? [
        path.join(process.env.ProgramData || 'C:\\ProgramData', APP_FOLDER_NAME, 'WhatsAppSession'),
        path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), APP_FOLDER_NAME, 'WhatsAppSession'),
        path.join(os.homedir(), `.${APP_FOLDER_NAME.toLowerCase()}`, 'WhatsAppSession'),
      ]
    : [
        path.join(os.homedir(), `.${APP_FOLDER_NAME.toLowerCase()}`, 'WhatsAppSession'),
      ];

  for (const dir of candidates) {
    try {
      fs.mkdirSync(dir, { recursive: true });
      const probe = path.join(dir, '.write-probe');
      fs.writeFileSync(probe, 'ok');
      fs.unlinkSync(probe);
      return dir;
    } catch {
      continue;
    }
  }
  const fallback = path.join(os.tmpdir(), APP_FOLDER_NAME, 'WhatsAppSession');
  fs.mkdirSync(fallback, { recursive: true });
  return fallback;
}

const SESSION_DIR = resolvePersistentSessionDir();
const STATS_FILE = path.join(SESSION_DIR, 'daily_stats.json');

// ─── Anti-Ban Persistent Daily/Hourly Quota Guard ─────────────────────────────
function todayKey() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function loadDailyStats() {
  const today = todayKey();
  try {
    if (fs.existsSync(STATS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(STATS_FILE, 'utf8'));
      if (parsed && parsed.date === today) {
        const oneHourAgo = Date.now() - 3600_000;
        return {
          date: today,
          totalSentToday: Number(parsed.totalSentToday || 0),
          bulkSentToday: Number(parsed.bulkSentToday || 0),
          bulkTimestamps: Array.isArray(parsed.bulkTimestamps)
            ? parsed.bulkTimestamps.filter((ts) => Number(ts) > oneHourAgo)
            : [],
        };
      }
    }
  } catch { /* reset if corrupt */ }
  return { date: today, totalSentToday: 0, bulkSentToday: 0, bulkTimestamps: [] };
}

let dailyStats = loadDailyStats();

function refreshStatsWindow() {
  const today = todayKey();
  if (dailyStats.date !== today) {
    dailyStats = { date: today, totalSentToday: 0, bulkSentToday: 0, bulkTimestamps: [] };
  } else {
    const oneHourAgo = Date.now() - 3600_000;
    dailyStats.bulkTimestamps = dailyStats.bulkTimestamps.filter((ts) => ts > oneHourAgo);
  }
}

function persistDailyStats() {
  try {
    const tmp = `${STATS_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(dailyStats, null, 2), 'utf8');
    fs.renameSync(tmp, STATS_FILE);
  } catch (err) {
    console.warn('[WA-Bridge] Could not persist daily_stats.json:', err?.message);
  }
}

function getAntiBanSnapshot() {
  refreshStatsWindow();
  return {
    date: dailyStats.date,
    totalSentToday: dailyStats.totalSentToday,
    maxTotalPerDay: MAX_TOTAL_PER_DAY,
    bulkSentToday: dailyStats.bulkSentToday,
    maxBulkPerDay: MAX_BULK_PER_DAY,
    bulkSentLastHour: dailyStats.bulkTimestamps.length,
    maxBulkPerHour: MAX_BULK_PER_HOUR,
    minGapMs: MIN_SEND_GAP_MS,
    queueLength: sendQueueDepth,
  };
}

function checkQuotaBeforeSend(isBulk) {
  refreshStatsWindow();
  if (dailyStats.totalSentToday >= MAX_TOTAL_PER_DAY) {
    return `Daily total WhatsApp send limit reached (${dailyStats.totalSentToday}/${MAX_TOTAL_PER_DAY}). Try again tomorrow to protect your number from ban.`;
  }
  if (isBulk) {
    if (dailyStats.bulkSentToday >= MAX_BULK_PER_DAY) {
      return `Daily bulk limit reached (${dailyStats.bulkSentToday}/${MAX_BULK_PER_DAY}). Pausing until tomorrow to protect your number.`;
    }
    if (dailyStats.bulkTimestamps.length >= MAX_BULK_PER_HOUR) {
      return `Hourly bulk limit reached (${dailyStats.bulkTimestamps.length}/${MAX_BULK_PER_HOUR} in the last hour). Wait before sending more bulk messages.`;
    }
  }
  return null;
}

function recordQuotaSend(isBulk) {
  refreshStatsWindow();
  dailyStats.totalSentToday += 1;
  if (isBulk) {
    dailyStats.bulkSentToday += 1;
    dailyStats.bulkTimestamps.push(Date.now());
  }
  persistDailyStats();
}

// ─── Bridge Runtime State ─────────────────────────────────────────────────────
let bridgeState = 'starting'; // 'starting' | 'notAuthorized' | 'authorized'
let linkedPhone = null;
let latestQrString = null;
let latestQrBase64 = null;
let lastError = null;
let sock = null;
let isShuttingDown = false;
let reconnectTimer = null;
let isStartingBaileys = false;

// Lazy-loaded modules (loaded AFTER port 3777 binds)
let baileysMod = null;
let QRCode = null;
let pinoMod = null;

// In-memory store of last 250 sent messages for Baileys E2EE retry (`getMessage`)
const recentSentMessages = new Map();
const MAX_RECENT_MESSAGES = 250;

function rememberSentMessage(msg) {
  const id = msg?.key?.id;
  if (!id || !msg?.message) return;
  recentSentMessages.set(id, msg.message);
  if (recentSentMessages.size > MAX_RECENT_MESSAGES) {
    const oldestKey = recentSentMessages.keys().next().value;
    if (oldestKey) recentSentMessages.delete(oldestKey);
  }
}

// 24-hour cache of sock.onWhatsApp lookups to avoid spamming WhatsApp servers
const onWhatsAppCache = new Map();
const ON_WA_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

// Sequential FIFO send queue with minimum 2.5s gap between any two sends
let sendQueueTail = Promise.resolve();
let sendQueueDepth = 0;
let lastSendFinishedAt = 0;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function enqueueSend(taskFn) {
  sendQueueDepth += 1;
  const run = sendQueueTail.then(async () => {
    try {
      const elapsed = Date.now() - lastSendFinishedAt;
      if (lastSendFinishedAt > 0 && elapsed < MIN_SEND_GAP_MS) {
        await sleep(MIN_SEND_GAP_MS - elapsed);
      }
      const result = await taskFn();
      lastSendFinishedAt = Date.now();
      return result;
    } finally {
      sendQueueDepth = Math.max(0, sendQueueDepth - 1);
    }
  });
  sendQueueTail = run.catch(() => {});
  return run;
}

// ─── Phone Normalization & 24h-Cached JID Resolution ──────────────────────────
function normalizePhoneDigits(rawInput, countryCode = DEFAULT_COUNTRY_CODE) {
  if (!rawInput) return null;
  const str = String(rawInput).trim();
  if (!str) return null;

  // Already a group JID or newsletter JID
  if (str.endsWith('@g.us') || str.endsWith('@newsletter')) {
    return str;
  }

  const withoutDomain = str.replace(/@(c\.us|s\.whatsapp\.net|lid)$/i, '');
  let digits = withoutDomain.replace(/\D/g, '');
  if (!digits) return null;

  const cc = String(countryCode || DEFAULT_COUNTRY_CODE).replace(/\D/g, '') || '92';

  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  if (digits.startsWith('0')) {
    digits = `${cc}${digits.slice(1)}`;
  } else if (digits.length === 10 && cc === '92') {
    digits = `92${digits}`;
  } else if (digits.length === 10 && !digits.startsWith(cc)) {
    digits = `${cc}${digits}`;
  }

  if (digits.length < 10) return null;
  return digits;
}

async function resolveWhatsAppJid(rawChatId, countryCode = DEFAULT_COUNTRY_CODE) {
  const normalized = normalizePhoneDigits(rawChatId, countryCode);
  if (!normalized) {
    throw new Error(`Invalid phone number / chatId: "${rawChatId}"`);
  }
  if (normalized.includes('@')) {
    return normalized;
  }

  const cached = onWhatsAppCache.get(normalized);
  if (cached && cached.expiresAt > Date.now()) {
    if (!cached.exists) {
      throw new Error(`Phone number +${normalized} is not registered on WhatsApp`);
    }
    return cached.jid;
  }

  const fallbackJid = `${normalized}@s.whatsapp.net`;
  if (!sock || typeof sock.onWhatsApp !== 'function') {
    return fallbackJid;
  }

  try {
    const results = await sock.onWhatsApp(normalized);
    const match = Array.isArray(results) ? results[0] : null;
    if (match && match.exists && match.jid) {
      onWhatsAppCache.set(normalized, {
        exists: true,
        jid: match.jid,
        expiresAt: Date.now() + ON_WA_CACHE_TTL_MS,
      });
      return match.jid;
    }
    if (match && match.exists === false) {
      onWhatsAppCache.set(normalized, {
        exists: false,
        jid: fallbackJid,
        expiresAt: Date.now() + ON_WA_CACHE_TTL_MS,
      });
      throw new Error(`Phone number +${normalized} is not registered on WhatsApp`);
    }
  } catch (err) {
    if (String(err?.message || '').includes('not registered on WhatsApp')) {
      throw err;
    }
    console.warn('[WA-Bridge] onWhatsApp lookup warning, falling back to JID:', err?.message);
  }

  onWhatsAppCache.set(normalized, {
    exists: true,
    jid: fallbackJid,
    expiresAt: Date.now() + ON_WA_CACHE_TTL_MS,
  });
  return fallbackJid;
}

// ─── Human Typing Simulation ──────────────────────────────────────────────────
async function simulateHumanTyping(jid, textHint = '') {
  if (!sock || typeof sock.sendPresenceUpdate !== 'function') return;
  try {
    await sock.sendPresenceUpdate('composing', jid);
    const baseMs = Math.min(2400, Math.max(850, 700 + Math.floor(String(textHint || '').length * 10)));
    const jitter = randomInt(150, 650);
    await sleep(baseMs + jitter);
    await sock.sendPresenceUpdate('paused', jid);
  } catch {
    /* presence updates are best-effort; never fail a send because of presence */
  }
}

// ─── Clear Auth Files (Preserve daily_stats.json) ─────────────────────────────
function clearAuthSessionFiles() {
  try {
    const entries = fs.readdirSync(SESSION_DIR);
    for (const entry of entries) {
      if (entry === 'daily_stats.json' || entry === 'daily_stats.json.tmp') continue;
      fs.rmSync(path.join(SESSION_DIR, entry), { recursive: true, force: true });
    }
  } catch (err) {
    console.warn('[WA-Bridge] Failed to clear session directory:', err?.message);
  }
}

// ─── Lazy Baileys Initialization ──────────────────────────────────────────────
async function loadBaileysDependencies() {
  if (!baileysMod) baileysMod = await import('@whiskeysockets/baileys');
  if (!QRCode) {
    const mod = await import('qrcode');
    QRCode = mod.default || mod;
  }
  if (!pinoMod) {
    const mod = await import('pino');
    pinoMod = mod.default || mod;
  }
}

async function startBaileysClient() {
  if (isShuttingDown || isStartingBaileys) return;
  isStartingBaileys = true;

  try {
    await loadBaileysDependencies();
    const makeWASocket = baileysMod.default?.default || baileysMod.makeWASocket || baileysMod.default;
    const {
      useMultiFileAuthState,
      DisconnectReason,
      makeCacheableSignalKeyStore,
      fetchLatestBaileysVersion,
      fetchLatestWaWebVersion,
      Browsers,
    } = baileysMod;

    const logger = pinoMod({ level: process.env.WA_LOG_LEVEL || 'silent' });
    const { state, saveCreds } = await useMultiFileAuthState(SESSION_DIR);

    let version;
    try {
      if (typeof fetchLatestWaWebVersion === 'function') {
        const res = await fetchLatestWaWebVersion({});
        if (res?.version) version = res.version;
      }
      if (!version && typeof fetchLatestBaileysVersion === 'function') {
        const res = await fetchLatestBaileysVersion();
        if (res?.version) version = res.version;
      }
    } catch (vErr) {
      console.warn('[WA-Bridge] Version fetch fallback:', vErr?.message);
    }

    const socketConfig = {
      auth: {
        creds: state.creds,
        keys: makeCacheableSignalKeyStore(state.keys, logger),
      },
      logger,
      printQRInTerminal: false,
      markOnlineOnConnect: false,
      syncFullHistory: false,
      generateHighQualityLinkPreview: false,
      defaultQueryTimeoutMs: 60_000,
      browser: Browsers?.windows ? Browsers.windows('Desktop') : ['Rauf Glass POS', 'Chrome', '128.0.0'],
      getMessage: async (key) => {
        const stored = key?.id ? recentSentMessages.get(key.id) : null;
        return stored || undefined;
      },
    };
    if (version) {
      socketConfig.version = version;
    }

    const newSock = makeWASocket(socketConfig);
    sock = newSock;

    newSock.ev.on('creds.update', saveCreds);

    newSock.ev.on('connection.update', async (update) => {
      if (sock !== newSock) return;
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        latestQrString = qr;
        bridgeState = 'notAuthorized';
        linkedPhone = null;
        lastError = null;
        try {
          const dataUrl = await QRCode.toDataURL(qr, {
            width: 320,
            margin: 2,
            errorCorrectionLevel: 'M',
          });
          latestQrBase64 = dataUrl.replace(/^data:image\/png;base64,/, '');
        } catch (qErr) {
          console.error('[WA-Bridge] QR generation failed:', qErr?.message);
        }
      }

      if (connection === 'open') {
        bridgeState = 'authorized';
        latestQrString = null;
        latestQrBase64 = null;
        lastError = null;
        const rawId = newSock.user?.id || '';
        linkedPhone = rawId.split(':')[0].split('@')[0] || null;
        console.log(`[WA-Bridge] Connected & Authorized as +${linkedPhone || 'unknown'}`);
      }

      if (connection === 'close') {
        const statusCode =
          lastDisconnect?.error?.output?.statusCode ??
          lastDisconnect?.error?.statusCode ??
          0;
        const errMsg = lastDisconnect?.error?.message || `Disconnected (code ${statusCode})`;
        lastError = errMsg;

        if (isShuttingDown) return;

        const isLoggedOut =
          statusCode === DisconnectReason?.loggedOut ||
          statusCode === 401;

        if (isLoggedOut) {
          console.log('[WA-Bridge] Session logged out — clearing auth & generating new QR...');
          bridgeState = 'notAuthorized';
          linkedPhone = null;
          latestQrString = null;
          latestQrBase64 = null;
          clearAuthSessionFiles();
          scheduleReconnect(1500);
        } else {
          console.log(`[WA-Bridge] Connection closed (${errMsg}) — reconnecting...`);
          bridgeState = linkedPhone ? 'starting' : 'notAuthorized';
          scheduleReconnect(3000);
        }
      }
    });
  } catch (err) {
    lastError = err?.message || String(err);
    console.error('[WA-Bridge] Failed to initialize Baileys:', err);
    scheduleReconnect(5000);
  } finally {
    isStartingBaileys = false;
  }
}

function scheduleReconnect(delayMs = 3000) {
  if (isShuttingDown) return;
  if (reconnectTimer) clearTimeout(reconnectTimer);
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    void startBaileysClient();
  }, delayMs);
}

// ─── HTTP Helpers & Binary-Safe Multipart Parser ──────────────────────────────
function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
}

function sendJson(res, statusCode, payload) {
  setCorsHeaders(res);
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error('Request payload too large (max 25 MB)'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

/**
 * Extract Content-Disposition parameter supporting BOTH quoted (`name="file"`)
 * AND unquoted (`name=file`, `filename=bill.png`) values (required for .NET MultipartFormDataContent).
 */
function parseDispositionParam(headerValue, paramName) {
  if (!headerValue) return null;
  const quoted = headerValue.match(new RegExp(`(?:^|;\\s*)${paramName}\\s*=\\s*"([^"]*)"`, 'i'));
  if (quoted) return quoted[1];
  const unquoted = headerValue.match(new RegExp(`(?:^|;\\s*)${paramName}\\s*=\\s*([^;\\r\\n]+)`, 'i'));
  if (unquoted) return unquoted[1].trim();
  return null;
}

function parseMultipartFormData(rawBuffer, contentTypeHeader) {
  const bMatch = String(contentTypeHeader || '').match(/boundary=(?:"([^"]+)"|([^\s;]+))/i);
  if (!bMatch) {
    throw new Error('Missing multipart/form-data boundary');
  }
  const boundary = bMatch[1] || bMatch[2];
  const delimiter = Buffer.from(`--${boundary}`);
  const headerSep = Buffer.from('\r\n\r\n');

  const fields = {};
  const files = {};

  let pos = rawBuffer.indexOf(delimiter);
  while (pos !== -1) {
    pos += delimiter.length;
    // End boundary `--`
    if (rawBuffer[pos] === 0x2d && rawBuffer[pos + 1] === 0x2d) break;
    // Skip CRLF after boundary
    if (rawBuffer[pos] === 0x0d && rawBuffer[pos + 1] === 0x0a) pos += 2;

    const nextPos = rawBuffer.indexOf(delimiter, pos);
    if (nextPos === -1) break;

    // Strip trailing CRLF before next boundary
    let partEnd = nextPos;
    if (partEnd >= 2 && rawBuffer[partEnd - 2] === 0x0d && rawBuffer[partEnd - 1] === 0x0a) {
      partEnd -= 2;
    }

    const partBuf = rawBuffer.subarray(pos, partEnd);
    const sepIdx = partBuf.indexOf(headerSep);
    if (sepIdx !== -1) {
      const headerStr = partBuf.subarray(0, sepIdx).toString('utf8');
      const bodyBuf = partBuf.subarray(sepIdx + headerSep.length);

      const dispMatch = headerStr.match(/content-disposition\s*:\s*([^\r\n]+)/i);
      const typeMatch = headerStr.match(/content-type\s*:\s*([^\r\n;]+)/i);
      const dispVal = dispMatch ? dispMatch[1] : '';
      const fieldName = parseDispositionParam(dispVal, 'name');
      const fileName = parseDispositionParam(dispVal, 'filename');
      const mimeType = typeMatch ? typeMatch[1].trim().toLowerCase() : 'application/octet-stream';

      if (fieldName) {
        if (fileName !== null || fieldName === 'file') {
          files[fieldName] = {
            buffer: Buffer.from(bodyBuf),
            fileName: fileName || 'attachment.bin',
            mimeType,
          };
        } else {
          fields[fieldName] = bodyBuf.toString('utf8');
        }
      }
    }

    pos = nextPos;
  }

  return { fields, files };
}

function isImageUpload(mimeType, fileName) {
  if (/^image\//i.test(String(mimeType || ''))) return true;
  return /\.(png|jpe?g|webp|gif|bmp)$/i.test(String(fileName || ''));
}

// ─── HTTP Server Routes ───────────────────────────────────────────────────────
const server = http.createServer(async (req, res) => {
  setCorsHeaders(res);

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
  const pathname = parsedUrl.pathname.replace(/\/+$/, '') || '/';

  try {
    // 1. GET /health & GET /state
    if (req.method === 'GET' && (pathname === '/health' || pathname === '/state' || pathname === '/')) {
      return sendJson(res, 200, {
        ok: true,
        state: bridgeState,
        phone: linkedPhone,
        qrAvailable: Boolean(latestQrBase64),
        lastError,
        sessionDir: SESSION_DIR,
        antiBan: getAntiBanSnapshot(),
      });
    }

    // 2. GET /qr
    if (req.method === 'GET' && pathname === '/qr') {
      if (bridgeState === 'authorized') {
        return sendJson(res, 200, {
          type: 'alreadyLogged',
          message: `WhatsApp is already linked (+${linkedPhone || 'connected'})`,
          phone: linkedPhone,
        });
      }
      if (latestQrBase64) {
        return sendJson(res, 200, {
          type: 'qrCode',
          message: latestQrBase64,
          dataUrl: `data:image/png;base64,${latestQrBase64}`,
        });
      }
      return sendJson(res, 200, {
        type: 'pending',
        message: 'Generating QR code, please wait a moment...',
        state: bridgeState,
      });
    }

    // 3. POST /sendMessage
    if (req.method === 'POST' && pathname === '/sendMessage') {
      if (bridgeState !== 'authorized' || !sock) {
        return sendJson(res, 503, {
          ok: false,
          error: 'WhatsApp is not linked yet. Please scan the QR code in WhatsApp Settings.',
          state: bridgeState,
        });
      }

      const raw = await readRawBody(req);
      let body = {};
      try {
        body = JSON.parse(raw.toString('utf8') || '{}');
      } catch {
        return sendJson(res, 400, { ok: false, error: 'Invalid JSON body' });
      }

      const chatId = body.chatId || body.phone || body.to;
      const message = String(body.message ?? body.text ?? '').trim();
      const isBulk = Boolean(body.isBulk);
      const countryCode = body.countryCode || DEFAULT_COUNTRY_CODE;

      if (!chatId) return sendJson(res, 400, { ok: false, error: 'chatId / phone is required' });
      if (!message) return sendJson(res, 400, { ok: false, error: 'message is required' });

      const quotaErr = checkQuotaBeforeSend(isBulk);
      if (quotaErr) {
        return sendJson(res, 429, { ok: false, error: quotaErr, antiBan: getAntiBanSnapshot() });
      }

      const result = await enqueueSend(async () => {
        const innerQuotaErr = checkQuotaBeforeSend(isBulk);
        if (innerQuotaErr) throw Object.assign(new Error(innerQuotaErr), { statusCode: 429 });

        const jid = await resolveWhatsAppJid(chatId, countryCode);
        await simulateHumanTyping(jid, message);
        const sent = await sock.sendMessage(jid, { text: message });
        rememberSentMessage(sent);
        recordQuotaSend(isBulk);
        return {
          ok: true,
          idMessage: sent?.key?.id || 'sent',
          jid,
          antiBan: getAntiBanSnapshot(),
        };
      });

      return sendJson(res, 200, result);
    }

    // 4. POST /sendFileByUpload (multipart/form-data OR JSON base64 convenience)
    if (req.method === 'POST' && pathname === '/sendFileByUpload') {
      if (bridgeState !== 'authorized' || !sock) {
        return sendJson(res, 503, {
          ok: false,
          error: 'WhatsApp is not linked yet. Please scan the QR code in WhatsApp Settings.',
          state: bridgeState,
        });
      }

      const contentType = req.headers['content-type'] || '';
      const raw = await readRawBody(req);

      let chatId = '';
      let caption = '';
      let isBulk = false;
      let countryCode = DEFAULT_COUNTRY_CODE;
      let fileBuffer = null;
      let fileName = 'bill-receipt.png';
      let mimeType = 'image/png';

      if (/multipart\/form-data/i.test(contentType)) {
        const { fields, files } = parseMultipartFormData(raw, contentType);
        chatId = fields.chatId || fields.phone || fields.to || '';
        caption = fields.caption || '';
        isBulk = fields.isBulk === 'true' || fields.isBulk === '1';
        countryCode = fields.countryCode || DEFAULT_COUNTRY_CODE;
        const uploaded = files.file || Object.values(files)[0];
        if (uploaded) {
          fileBuffer = uploaded.buffer;
          fileName = uploaded.fileName || fileName;
          mimeType = uploaded.mimeType || mimeType;
        }
      } else {
        // Optional JSON fallback `{ chatId, image/fileBase64, caption, fileName, mimeType }`
        let body = {};
        try {
          body = JSON.parse(raw.toString('utf8') || '{}');
        } catch {
          return sendJson(res, 400, { ok: false, error: 'Expected multipart/form-data or JSON body' });
        }
        chatId = body.chatId || body.phone || body.to || '';
        caption = body.caption || '';
        isBulk = Boolean(body.isBulk);
        countryCode = body.countryCode || DEFAULT_COUNTRY_CODE;
        const b64 = body.fileBase64 || body.image || '';
        if (b64) {
          const m = String(b64).match(/^data:([^;]+);base64,(.+)$/);
          if (m) {
            mimeType = m[1];
            fileBuffer = Buffer.from(m[2], 'base64');
            const ext = mimeType.includes('jpeg') ? 'jpg' : (mimeType.split('/')[1] || 'png');
            fileName = body.fileName || `bill-receipt.${ext}`;
          } else {
            fileBuffer = Buffer.from(b64, 'base64');
            fileName = body.fileName || fileName;
            mimeType = body.mimeType || mimeType;
          }
        }
      }

      if (!chatId) return sendJson(res, 400, { ok: false, error: 'chatId / phone is required' });
      if (!fileBuffer || fileBuffer.length === 0) {
        return sendJson(res, 400, { ok: false, error: 'file upload is required' });
      }

      const quotaErr = checkQuotaBeforeSend(isBulk);
      if (quotaErr) {
        return sendJson(res, 429, { ok: false, error: quotaErr, antiBan: getAntiBanSnapshot() });
      }

      const result = await enqueueSend(async () => {
        const innerQuotaErr = checkQuotaBeforeSend(isBulk);
        if (innerQuotaErr) throw Object.assign(new Error(innerQuotaErr), { statusCode: 429 });

        const jid = await resolveWhatsAppJid(chatId, countryCode);
        await simulateHumanTyping(jid, caption || fileName);

        const content = isImageUpload(mimeType, fileName)
          ? { image: fileBuffer, caption: caption || undefined }
          : { document: fileBuffer, mimetype: mimeType || 'application/octet-stream', fileName, caption: caption || undefined };

        const sent = await sock.sendMessage(jid, content);
        rememberSentMessage(sent);
        recordQuotaSend(isBulk);
        return {
          ok: true,
          idMessage: sent?.key?.id || 'sent',
          jid,
          antiBan: getAntiBanSnapshot(),
        };
      });

      return sendJson(res, 200, result);
    }

    // 5. POST /logout
    if (req.method === 'POST' && pathname === '/logout') {
      try {
        if (sock) {
          try { await sock.logout(); } catch { /* ignore if already disconnected */ }
          try { sock.end(undefined); } catch { /* ignore */ }
          sock = null;
        }
      } catch { /* ignore */ }

      bridgeState = 'notAuthorized';
      linkedPhone = null;
      latestQrString = null;
      latestQrBase64 = null;
      lastError = null;
      onWhatsAppCache.clear();
      clearAuthSessionFiles();

      // Immediately start fresh Baileys session to generate new QR
      scheduleReconnect(600);

      return sendJson(res, 200, {
        ok: true,
        message: 'WhatsApp unlinked. Generating a fresh QR code...',
        state: bridgeState,
      });
    }

    return sendJson(res, 404, { ok: false, error: `Route not found: ${req.method} ${pathname}` });
  } catch (err) {
    const code = err?.statusCode && Number.isInteger(err.statusCode) ? err.statusCode : 500;
    console.error(`[WA-Bridge] ${req.method} ${pathname} error:`, err?.message || err);
    return sendJson(res, code, { ok: false, error: err?.message || 'Internal bridge error' });
  }
});

// Bind port FIRST so /health responds in <100ms, then lazy-load Baileys
server.listen(PORT, HOST, () => {
  console.log(`[WA-Bridge] Listening on http://${HOST}:${PORT} (Session: ${SESSION_DIR})`);
  setImmediate(() => {
    void startBaileysClient();
  });
});

// Graceful shutdown: end socket WITHOUT logging out so phone stays linked across restarts!
function gracefulShutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(`[WA-Bridge] Received ${signal} — closing socket cleanly (keeping session linked)...`);
  if (reconnectTimer) clearTimeout(reconnectTimer);
  try {
    if (sock) sock.end(undefined);
  } catch { /* ignore */ }
  server.close(() => {
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 2500).unref();
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('uncaughtException', (err) => {
  lastError = err?.message || String(err);
  console.error('[WA-Bridge] Uncaught exception:', err);
});
process.on('unhandledRejection', (err) => {
  lastError = err?.message || String(err);
  console.error('[WA-Bridge] Unhandled rejection:', err);
});
