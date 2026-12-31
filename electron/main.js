const { app, BrowserWindow, Menu, ipcMain, shell, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const { spawn } = require('child_process');

// Auto-launch the permanent local WhatsApp Bridge tray host if port 3777 isn't up yet.
// Detached so closing/logging out of the POS desktop app NEVER disconnects WhatsApp.
function ensureWhatsAppBridgeRunning() {
  if (process.platform !== 'win32') return;
  const req = http.get('http://127.0.0.1:3778/health', { timeout: 1200 }, (res) => {
    res.resume();
  });
  req.on('error', () => {
    const candidates = [
      path.join(__dirname, '..', 'whatsapp-bridge', 'WhatsAppBridgeHost.exe'),
      path.join(process.resourcesPath || '', 'whatsapp-bridge', 'WhatsAppBridgeHost.exe'),
    ];
    for (const exePath of candidates) {
      if (fs.existsSync(exePath)) {
        try {
          const child = spawn(exePath, [], {
            cwd: path.dirname(exePath),
            detached: true,
            stdio: 'ignore',
            windowsHide: true,
          });
          child.unref();
          console.log(`[POS Desktop] Auto-launched WhatsAppBridgeHost: ${exePath}`);
        } catch (err) {
          console.warn('[POS Desktop] Failed to auto-launch WhatsAppBridgeHost:', err.message);
        }
        break;
      }
    }
  });
  req.on('timeout', () => req.destroy());
}

// Determine production target URL or local development URL
const DEFAULT_PRODUCTION_URL = 'https://raufglassstore-omega.vercel.app';
const CONFIG_FILE = path.join(app.getPath('userData'), 'pos-config.json');

function getSavedServerUrl() {
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      const data = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
      if (data && data.serverUrl && typeof data.serverUrl === 'string') {
        return data.serverUrl.trim();
      }
    }
  } catch (err) {
    console.error('Error reading saved server URL:', err);
  }
  return DEFAULT_PRODUCTION_URL;
}

function saveServerUrl(url) {
  try {
    fs.writeFileSync(CONFIG_FILE, JSON.stringify({ serverUrl: url.trim() }, null, 2), 'utf8');
  } catch (err) {
    console.error('Error saving server URL:', err);
  }
}

let mainWindow = null;
const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged;

function getTargetUrl() {
  if (process.env.APP_URL) {
    return process.env.APP_URL;
  }
  if (isDev && process.env.ELECTRON_START_URL) {
    return process.env.ELECTRON_START_URL;
  }
  return getSavedServerUrl();
}

function createWindow() {
  const iconPath = path.join(__dirname, '..', 'public', 'rapidtechpro-icon.ico');

  mainWindow = new BrowserWindow({
    width: 1366,
    height: 768,
    minWidth: 1024,
    minHeight: 640,
    title: 'Zain Traders - Rauf Glass Store POS',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
      webSecurity: true,
    },
    autoHideMenuBar: false,
    show: false,
    backgroundColor: '#0f172a',
  });

  mainWindow.maximize();
  mainWindow.show();

  const targetUrl = getTargetUrl();
  console.log(`[POS Desktop] Loading: ${targetUrl}`);
  mainWindow.loadURL(targetUrl);

  // If page load fails (e.g. offline / DNS issue), show custom fallback
  mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription, validatedURL) => {
    // Ignore -3 (ABORTED) such as user navigating before page finishes
    if (errorCode === -3) return;

    console.warn(`[POS Desktop] Failed to load ${validatedURL}: ${errorDescription} (${errorCode})`);
    const errorPagePath = path.join(__dirname, 'error.html');
    if (fs.existsSync(errorPagePath)) {
      mainWindow.loadFile(errorPagePath, {
        query: {
          url: validatedURL || targetUrl,
          error: errorDescription,
          code: String(errorCode),
        },
      });
    }
  });

  // Open external links in default system browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      if (!url.includes('raufglassstore') && !url.includes('localhost') && !url.includes('127.0.0.1')) {
        shell.openExternal(url);
        return { action: 'deny' };
      }
    }
    return { action: 'allow' };
  });

  setupAppMenu();
}

function setupAppMenu() {
  const template = [
    {
      label: 'File',
      submenu: [
        {
          label: 'Print (Ctrl+P)',
          accelerator: 'CmdOrCtrl+P',
          click: () => {
            if (mainWindow && mainWindow.webContents) {
              mainWindow.webContents.print();
            }
          },
        },
        { type: 'separator' },
        {
          label: 'Configure Server URL...',
          click: async () => {
            const currentUrl = getSavedServerUrl();
            const { response } = await dialog.showMessageBox(mainWindow, {
              type: 'question',
              buttons: ['Keep Current', 'Reset to Default (Vercel)', 'Localhost (Port 3000)'],
              defaultId: 0,
              title: 'Server Connection',
              message: `Current Server URL:\n${currentUrl}\n\nSelect an option to switch server:`,
            });

            if (response === 1) {
              saveServerUrl(DEFAULT_PRODUCTION_URL);
              mainWindow.loadURL(DEFAULT_PRODUCTION_URL);
            } else if (response === 2) {
              saveServerUrl('http://localhost:3000');
              mainWindow.loadURL('http://localhost:3000');
            }
          },
        },
        { type: 'separator' },
        {
          label: 'Exit',
          accelerator: 'Alt+F4',
          click: () => app.quit(),
        },
      ],
    },
    {
      label: 'View',
      submenu: [
        {
          label: 'Reload',
          accelerator: 'CmdOrCtrl+R',
          click: () => {
            if (mainWindow) mainWindow.reload();
          },
        },
        {
          label: 'Force Reload',
          accelerator: 'CmdOrCtrl+Shift+R',
          click: () => {
            if (mainWindow) mainWindow.webContents.reloadIgnoringCache();
          },
        },
        {
          label: 'Home Dashboard',
          accelerator: 'CmdOrCtrl+H',
          click: () => {
            if (mainWindow) {
              const base = getTargetUrl().replace(/\/$/, '');
              mainWindow.loadURL(`${base}/dashboard`);
            }
          },
        },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        { role: 'close' },
      ],
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'Toggle Developer Tools',
          accelerator: 'Ctrl+Shift+I',
          click: () => {
            if (mainWindow) mainWindow.webContents.toggleDevTools();
          },
        },
        { type: 'separator' },
        {
          label: 'About Zain Traders POS',
          click: () => {
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: 'About Zain Traders POS',
              message: 'Zain Traders - Mandi Bahauddin\nRauf Glass Store POS Desktop App\nVersion 1.0.0\n\nSupports Thermal Receipt Printing, Glass Label Stickers, and Offline Detection.',
            });
          },
        },
      ],
    },
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

// IPC Handlers for Renderer
ipcMain.handle('get-printers', async () => {
  if (!mainWindow) return [];
  return await mainWindow.webContents.getPrintersAsync();
});

ipcMain.handle('print-silent', async (event, options = {}) => {
  if (!mainWindow) return false;
  return new Promise((resolve) => {
    mainWindow.webContents.print(
      {
        silent: options.silent ?? true,
        printBackground: true,
        deviceName: options.deviceName || '',
        margins: { marginType: 'none' },
        ...options,
      },
      (success, failureReason) => {
        if (!success) {
          console.warn('[Print Error]:', failureReason);
        }
        resolve({ success, error: failureReason });
      }
    );
  });
});

ipcMain.handle('reconnect', async () => {
  if (mainWindow) {
    const targetUrl = getTargetUrl();
    mainWindow.loadURL(targetUrl);
  }
});

// App Lifecycle
app.whenReady().then(() => {
  ensureWhatsAppBridgeRunning();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
