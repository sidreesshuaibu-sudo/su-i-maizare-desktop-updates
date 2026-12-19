const { app, BrowserWindow, ipcMain } = require('electron');
const { autoUpdater } = require('electron-updater');
const http = require('http');
const fs = require('fs');
const path = require('path');

const DESKTOP_UPDATE_URL = 'https://su-i-maizare-3fc63.web.app/desktop-updates/';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.cjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.webp': 'image/webp',
};

let mainWindow = null;
let localServer = null;
let updaterConfigured = false;
let updateDownloaded = false;

function sendStatusToWindow(statusData) {
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
    mainWindow.webContents.send('electron-update-status', statusData);
  }
}

function normalizeVersion(value) {
  if (!value || typeof value !== 'string') return '';
  return value.trim().replace(/^v/i, '');
}

function compareVersions(a, b) {
  const cleanA = normalizeVersion(a);
  const cleanB = normalizeVersion(b);
  const [coreA, preA] = cleanA.split('-', 2);
  const [coreB, preB] = cleanB.split('-', 2);
  const partsA = coreA.split('.').map((p) => Number.parseInt(p, 10) || 0);
  const partsB = coreB.split('.').map((p) => Number.parseInt(p, 10) || 0);
  const maxLen = Math.max(partsA.length, partsB.length);

  for (let i = 0; i < maxLen; i++) {
    const segA = partsA[i] ?? 0;
    const segB = partsB[i] ?? 0;
    if (segA > segB) return 1;
    if (segA < segB) return -1;
  }

  if (!preA && preB) return 1;
  if (preA && !preB) return -1;
  if (preA && preB) {
    if (preA > preB) return 1;
    if (preA < preB) return -1;
  }

  return 0;
}

function formatReleaseNotes(notes) {
  if (!notes) return [];
  if (typeof notes === 'string') {
    const stripped = notes.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    return stripped ? [stripped] : [];
  }
  if (Array.isArray(notes)) {
    return notes
      .map((entry) => {
        if (typeof entry === 'string') return entry.trim();
        if (entry && typeof entry === 'object' && typeof entry.note === 'string') {
          return entry.note.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        }
        return '';
      })
      .filter(Boolean);
  }
  return [];
}

function configureAutoUpdater() {
  if (updaterConfigured) return;
  updaterConfigured = true;

  // Optional file logging for desktop update diagnostics
  try {
    const log = require('electron-log');
    if (log?.transports?.file) {
      log.transports.file.level = 'info';
    }
    autoUpdater.logger = log;
  } catch {
    // Fallback safely if electron-log is unavailable
  }

  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;

  // Configure generic HTTP update provider hosted on existing Firebase Hosting project
  try {
    autoUpdater.setFeedURL({
      provider: 'generic',
      url: DESKTOP_UPDATE_URL,
      channel: 'latest',
    });
  } catch (err) {
    console.warn('Could not configure desktop update feed URL:', err?.message || err);
  }

  autoUpdater.on('checking-for-update', () => {
    sendStatusToWindow({
      isChecking: true,
      updateAvailable: false,
      errorMessage: null,
      statusMessage: 'Checking Firebase Hosting for desktop updates...',
    });
  });

  autoUpdater.on('update-available', (info) => {
    updateDownloaded = false;
    sendStatusToWindow({
      isChecking: false,
      updateAvailable: true,
      downloadComplete: false,
      currentVersion: app.getVersion(),
      latestVersion: info.version,
      releaseNotes: formatReleaseNotes(info.releaseNotes),
      errorMessage: null,
      statusMessage: `Desktop update v${info.version} is available.`,
    });
  });

  autoUpdater.on('update-not-available', (info) => {
    updateDownloaded = false;
    sendStatusToWindow({
      isChecking: false,
      updateAvailable: false,
      downloadComplete: false,
      currentVersion: app.getVersion(),
      latestVersion: info?.version || app.getVersion(),
      errorMessage: null,
      statusMessage: 'You are using the latest desktop release.',
    });
  });

  autoUpdater.on('download-progress', (progressObj) => {
    const pct = Math.round(progressObj.percent || 0);
    const mbPerSec = ((progressObj.bytesPerSecond || 0) / 1024 / 1024).toFixed(1);
    sendStatusToWindow({
      downloading: true,
      downloadProgress: pct,
      downloadStage: `Downloading update (${pct}% @ ${mbPerSec} MB/s)...`,
      errorMessage: null,
      statusMessage: `Downloading desktop update... ${pct}%`,
    });
  });

  autoUpdater.on('update-downloaded', (info) => {
    updateDownloaded = true;
    sendStatusToWindow({
      downloading: false,
      downloadComplete: true,
      downloadProgress: 100,
      downloadStage: null,
      updateAvailable: true,
      currentVersion: app.getVersion(),
      latestVersion: info.version,
      releaseNotes: formatReleaseNotes(info.releaseNotes),
      errorMessage: null,
      statusMessage: 'Update downloaded successfully. Restart to install.',
    });
  });

  autoUpdater.on('error', (err) => {
    sendStatusToWindow({
      isChecking: false,
      downloading: false,
      downloadStage: null,
      errorMessage: err?.message || 'Desktop updater encountered an error.',
      statusMessage: null,
    });
  });
}

function startStaticDistServer(distDir) {
  return new Promise((resolve, reject) => {
    if (localServer && localServer.listening) {
      const addr = localServer.address();
      resolve(typeof addr === 'object' && addr ? addr.port : 0);
      return;
    }

    const server = http.createServer((req, res) => {
      try {
        const reqUrl = new URL(req.url || '/', 'http://localhost');
        const safePath = path.normalize(decodeURIComponent(reqUrl.pathname)).replace(/^(\.\.[/\\])+/, '');
        let filePath = path.join(distDir, safePath === path.sep ? 'index.html' : safePath);

        // Prevent path traversal outside distDir
        if (!filePath.startsWith(distDir)) {
          res.writeHead(403);
          res.end('Forbidden');
          return;
        }

        if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
          // SPA fallback to index.html for client-side routes (/dashboard, /shop, etc.)
          filePath = path.join(distDir, 'index.html');
        }

        const ext = path.extname(filePath).toLowerCase();
        const contentType = MIME_TYPES[ext] || 'application/octet-stream';
        const isNoCache =
          ext === '.html' ||
          filePath.endsWith('sw.js') ||
          filePath.endsWith('app-version.json') ||
          ext === '.webmanifest';

        res.writeHead(200, {
          'Content-Type': contentType,
          'Cache-Control': isNoCache
            ? 'no-cache, no-store, must-revalidate'
            : 'public, max-age=3600',
        });

        fs.createReadStream(filePath).pipe(res);
      } catch {
        res.writeHead(500);
        res.end('Internal server error');
      }
    });

    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      localServer = server;
      const addr = server.address();
      resolve(typeof addr === 'object' && addr ? addr.port : 0);
    });
  });
}

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1366,
    height: 768,
    minWidth: 1024,
    minHeight: 650,
    title: 'SU & I MAIZARE Shop Management',
    icon: path.join(__dirname, '../public/pwa-512x512.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged;
  const distDir = path.join(__dirname, '../dist');

  if (isDev) {
    try {
      await mainWindow.loadURL('http://localhost:3000/dashboard');
    } catch {
      try {
        const port = await startStaticDistServer(distDir);
        await mainWindow.loadURL(`http://localhost:${port}/dashboard`);
      } catch {
        await mainWindow.loadFile(path.join(distDir, 'index.html'));
      }
    }
  } else {
    try {
      const port = await startStaticDistServer(distDir);
      await mainWindow.loadURL(`http://localhost:${port}/dashboard`);
    } catch {
      await mainWindow.loadFile(path.join(distDir, 'index.html'));
    }
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// IPC handlers for renderer communication
ipcMain.handle('get-app-version', () => {
  return app.getVersion();
});

ipcMain.handle('check-for-updates', async () => {
  const currentVersion = app.getVersion();

  if (!app.isPackaged) {
    return {
      updateAvailable: false,
      currentVersion,
      latestVersion: currentVersion,
      error:
        'Desktop auto-update checks run in the packaged Windows installer. Build and install via npm run electron:build first.',
    };
  }

  configureAutoUpdater();

  try {
    const result = await autoUpdater.checkForUpdates();
    const updateInfo = result?.updateInfo;
    const latestVersion = updateInfo?.version || currentVersion;
    const isAvail = Boolean(updateInfo && compareVersions(latestVersion, currentVersion) > 0);

    return {
      updateAvailable: isAvail,
      currentVersion,
      latestVersion,
      releaseNotes: formatReleaseNotes(updateInfo?.releaseNotes),
    };
  } catch (err) {
    return {
      updateAvailable: false,
      currentVersion,
      latestVersion: currentVersion,
      error: err?.message || 'Failed to check Firebase Hosting for desktop updates.',
    };
  }
});

ipcMain.handle('download-update', async () => {
  if (!app.isPackaged) {
    throw new Error('Cannot download desktop updates from an unpackaged development session.');
  }
  configureAutoUpdater();
  try {
    await autoUpdater.downloadUpdate();
    return { success: true };
  } catch (err) {
    throw new Error(err?.message || 'Failed to download desktop update.');
  }
});

ipcMain.handle('quit-and-install', () => {
  if (!app.isPackaged) {
    throw new Error('Cannot install desktop updates from an unpackaged development session.');
  }
  if (!updateDownloaded) {
    throw new Error('No downloaded update is ready to install yet.');
  }
  autoUpdater.quitAndInstall(false, true);
});

app.whenReady().then(() => {
  configureAutoUpdater();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('will-quit', () => {
  if (localServer) {
    try {
      localServer.close();
    } catch {
      // Ignore shutdown close error
    }
    localServer = null;
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
