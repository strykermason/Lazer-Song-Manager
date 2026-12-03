const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

let mainWindow = null;
let embeddedServer = null;
let serverBaseUrl = process.env.ELECTRON_DEV_URL || '';

// The preload API (including the update installer) is attached to every document
// the window shows, so only the app's own origin may be loaded into it.
function isTrustedAppUrl(targetUrl) {
  if (typeof targetUrl !== 'string' || !serverBaseUrl) return false;
  try {
    return new URL(targetUrl).origin === new URL(serverBaseUrl).origin;
  } catch {
    return false;
  }
}

// Release assets are always published as https://github.com/<owner>/<repo>/releases/download/…
// (the download redirect is followed by fetch, not validated here), so only the
// URL the renderer actually receives needs to be trusted.
const ALLOWED_UPDATE_HOST = 'github.com';

// Numeric segment comparison, so 1.1.10 is newer than 1.1.1 and an older release
// is never offered as an update.
function compareVersions(a, b) {
  const toParts = (value) =>
    String(value || '')
      .trim()
      .replace(/^v/i, '')
      .split('.')
      .map((part) => parseInt(part, 10) || 0);
  const left = toParts(a);
  const right = toParts(b);
  const len = Math.max(left.length, right.length);
  for (let i = 0; i < len; i += 1) {
    const l = left[i] || 0;
    const r = right[i] || 0;
    if (l !== r) return l > r ? 1 : -1;
  }
  return 0;
}

function isAllowedUpdateUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' && parsed.hostname.toLowerCase() === ALLOWED_UPDATE_HOST;
  } catch {
    return false;
  }
}

function resolveDefaultOsuFolder() {
  const home = os.homedir();
  let baseDir = '';
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
    const candidates = [path.join(appData, 'osu')];
    try {
      const usersBase = 'C:\\Users';
      if (fs.existsSync(usersBase)) {
        const entries = fs.readdirSync(usersBase, { withFileTypes: true });
        for (const entry of entries) {
          if (entry.isDirectory()) {
            const name = entry.name;
            if (['All Users', 'Default', 'Default User', 'Public', 'Default.migrated'].includes(name)) continue;
            candidates.push(path.join(usersBase, name, 'AppData', 'Roaming', 'osu'));
            candidates.push(path.join(usersBase, name, 'AppData', 'Local', 'osu'));
          }
        }
      }
    } catch {}
    for (const cand of candidates) {
      if (fs.existsSync(cand)) {
        baseDir = cand;
        break;
      }
    }
    if (!baseDir) baseDir = path.join(appData, 'osu');
  } else if (process.platform === 'darwin') {
    baseDir = path.join(home, 'Library', 'Application Support', 'osu');
  } else {
    baseDir = path.join(process.env.XDG_DATA_HOME || path.join(home, '.local', 'share'), 'osu');
  }

  try {
    const iniPath = path.join(baseDir, 'storage.ini');
    if (fs.existsSync(iniPath)) {
      const iniText = fs.readFileSync(iniPath, 'utf8');
      const match = /^FullPath\s*=\s*(.+)$/im.exec(iniText);
      if (match && match[1]) {
        const custom = match[1].trim().replace(/^["']|["']$/g, '').trim();
        if (custom && fs.existsSync(custom)) {
          return custom;
        }
      }
    }
  } catch {
    // Ignore storage.ini read errors
  }

  return fs.existsSync(baseDir) ? baseDir : home;
}

function classifyGenreNode(tags) {
  const t = (tags || '').toLowerCase();
  if (/anime|anisong|opening|ending|vocaloid|touhou|j-pop|jpop|utaite|hatsune|miku|naruto|ghoul|kimetsu|chainsaw|oshi no ko|monogatari|love live/.test(t)) return 'Anime';
  if (/electronic|edm|dubstep|drumstep|dnb|drum and bass|hardcore|speedcore|artcore|trance|techno|house|electro|future bass|synth|camellia|hardstyle|chiptune|bms/.test(t)) return 'Electronic';
  if (/rock|metal|guitar|punk|j-rock|jrock|alternative|indie|band|melodic death|post-hardcore|screamo/.test(t)) return 'Rock';
  if (/pop|dance|k-pop|kpop|disco|electropop|hip hop|r&b|jazz|acoustic/.test(t)) return 'Pop';
  if (/video game|game|soundtrack|ost|undertale|persona|devil may cry|final fantasy|sonic|zelda|pokemon|genshin|blue archive|arknights/.test(t)) return 'Video Game';
  return 'Other';
}

function normSongText(val) {
  return (val || '').normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
}

function scanDirectoryForOsuFiles(rootDir) {
  const sets = new Map();
  let scannedFiles = 0;
  const maxFiles = 20000;

  function walk(dir, depth) {
    if (depth > 4 || scannedFiles >= maxFiles) return;
    let items;
    try {
      items = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const item of items) {
      if (scannedFiles >= maxFiles) break;
      const fullPath = path.join(dir, item.name);
      if (item.isDirectory()) {
        walk(fullPath, depth + 1);
      } else if (item.isFile()) {
        scannedFiles += 1;
        let head = '';
        try {
          const fd = fs.openSync(fullPath, 'r');
          try {
            const buf = Buffer.allocUnsafe(2048);
            const bytesRead = fs.readSync(fd, buf, 0, 2048, 0);
            head = buf.subarray(0, bytesRead).toString('utf8');
          } finally {
            fs.closeSync(fd);
          }
        } catch {
          continue;
        }
        if (!/^osu file format v\d+/i.test(head.trimStart())) continue;

        const getField = (name) => {
          const m = new RegExp(`^${name}\\s*:\\s*(.+)$`, 'im').exec(head);
          return m ? m[1].trim() : '';
        };
        const title = getField('Title') || getField('TitleUnicode');
        const artist = getField('Artist') || getField('ArtistUnicode');
        if (!title && !artist) continue;

        const creator = getField('Creator');
        const difficulty = getField('Version') || 'Normal';
        const tags = getField('Tags');
        const rawSetId = Number(getField('BeatmapSetID'));
        const beatmapSetId = Number.isFinite(rawSetId) && rawSetId > 0 ? rawSetId : null;
        const od = Number(getField('OverallDifficulty'));
        const ar = Number(getField('ApproachRate'));
        const baseVal = Number.isFinite(od) && Number.isFinite(ar) ? (od + ar) / 2 : 5.5;
        const stars = Number(Math.min(9.5, Math.max(1.5, baseVal * 0.68)).toFixed(2));

        const key = `${normSongText(artist)}::${normSongText(title)}`;
        const diffKey = `${normSongText(difficulty)}::${normSongText(creator)}`;
        const existing = sets.get(key);
        if (existing) {
          if (creator) existing._creators.add(creator);
          if (!existing._diffKeys.has(diffKey)) {
            existing._diffKeys.add(diffKey);
            existing.difficultyList.push({
              name: difficulty,
              creator: creator || undefined,
              starRating: stars,
            });
            existing.difficulties = existing.difficultyList.length;
          }
          existing.starRating = Math.max(existing.starRating, stars);
        } else {
          const seed = Array.from(key).reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) >>> 0, 7);
          sets.set(key, {
            id: `folder-${sets.size + 1}-${seed}`,
            onlineId: beatmapSetId ?? 200000 + (seed % 1800000),
            title: title || 'Untitled Beatmap',
            artist: artist || 'Unknown Artist',
            creator: creator || undefined,
            starRating: stars,
            // Heuristic from AR/OD, not real osu! difficulty data.
            starRatingEstimated: true,
            tags,
            difficulties: 1,
            difficultyList: [{ name: difficulty, creator: creator || undefined, starRating: stars }],
            genre: classifyGenreNode(tags),
            _diffKeys: new Set([diffKey]),
            _creators: new Set(creator ? [creator] : []),
          });
        }
      }
    }
  }

  const filesSubDir = path.join(rootDir, 'files');
  walk(fs.existsSync(filesSubDir) ? filesSubDir : rootDir, 0);
  return Array.from(sets.values()).map(({ _diffKeys, _creators, ...rest }) => {
    const creatorsArr = Array.from(_creators);
    return {
      ...rest,
      creator:
        creatorsArr.length === 0
          ? undefined
          : creatorsArr.length === 1
            ? creatorsArr[0]
            : `${creatorsArr[0]} (+${creatorsArr.length - 1})`,
    };
  });
}

async function callBackendAutoPull(customPath) {
  if (!serverBaseUrl) {
    return { found: false, osuRunning: false };
  }
  const url = `${serverBaseUrl}/api/local-osu/auto-pull`;
  const res = customPath
    ? await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ customPath }),
      })
    : await fetch(url);
  if (!res.ok) {
    return { found: false, osuRunning: false };
  }
  return await res.json();
}

async function startBackendIfNeeded() {
  if (process.env.ELECTRON_DEV_URL) {
    serverBaseUrl = process.env.ELECTRON_DEV_URL;
    return serverBaseUrl;
  }

  process.env.LSM_EMBEDDED = '1';
  const appRoot = path.resolve(__dirname, '..');
  const serverEntry = path.join(appRoot, 'dist-electron', 'server.mjs');
  const distDir = path.join(appRoot, 'dist');

  if (!fs.existsSync(serverEntry)) {
    throw new Error(
      `Missing bundled backend at ${serverEntry}. Run "npm run build:desktop" before launching Electron.`
    );
  }

  const mod = await import(pathToFileURL(serverEntry).href);
  let started;
  try {
    started = await mod.startServer({
      port: 45123,
      host: '127.0.0.1',
      production: true,
      distDir,
    });
  } catch {
    started = await mod.startServer({
      port: 0,
      host: '127.0.0.1',
      production: true,
      distDir,
    });
  }
  embeddedServer = started.server;
  serverBaseUrl = `http://127.0.0.1:${started.port}`;
  return serverBaseUrl;
}

function createWindow(url) {
  const iconPath = path.join(__dirname, '..', 'resources', 'icon.png');
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 980,
    minHeight: 660,
    backgroundColor: '#0E0C13',
    autoHideMenuBar: true,
    title: 'Lazer Song Manager (LSM)',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url: targetUrl }) => {
    if (/^https?:\/\//i.test(targetUrl)) {
      void shell.openExternal(targetUrl);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    if (isTrustedAppUrl(targetUrl)) return;
    event.preventDefault();
    if (/^https?:\/\//i.test(targetUrl)) {
      void shell.openExternal(targetUrl);
    }
  });

  void mainWindow.loadURL(url);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

ipcMain.handle('lsm:auto-pull', async (_event, customPath) => {
  return await callBackendAutoPull(typeof customPath === 'string' ? customPath : undefined);
});

ipcMain.handle('lsm:pick-folder', async (_event, initialPath) => {
  const defaultPath =
    typeof initialPath === 'string' && initialPath && fs.existsSync(initialPath)
      ? initialPath
      : resolveDefaultOsuFolder();

  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Select osu!lazer Data Folder',
    defaultPath,
    properties: ['openDirectory'],
  });

  if (result.canceled || result.filePaths.length === 0) {
    return { canceled: true };
  }

  const folderPath = result.filePaths[0];
  const realmResult = await callBackendAutoPull(folderPath);
  if (realmResult.found && Array.isArray(realmResult.songs) && realmResult.songs.length > 0) {
    return { canceled: false, ...realmResult };
  }

  const folderSongs = scanDirectoryForOsuFiles(folderPath);
  if (folderSongs.length > 0) {
    return {
      canceled: false,
      found: true,
      osuRunning: Boolean(realmResult.osuRunning),
      sourcePath: folderPath,
      songs: folderSongs,
      info: {
        mode: 'folder',
        fileName: path.basename(folderPath),
        folderPath,
        osuRunning: Boolean(realmResult.osuRunning),
        note: `Scanned ${folderSongs.length} beatmap sets from "${folderPath}".`,
      },
    };
  }

  return {
    canceled: false,
    found: Boolean(realmResult.found),
    sourcePath: folderPath,
    songs: realmResult.songs || [],
    info: realmResult.info || {
      mode: 'folder',
      fileName: path.basename(folderPath),
      folderPath,
      note: `Selected "${folderPath}", but no beatmaps or client.realm entries were found inside.`,
    },
  };
});

ipcMain.handle('lsm:pick-realm', async (_event, initialPath) => {
  const baseDir =
    typeof initialPath === 'string' && initialPath && fs.existsSync(initialPath)
      ? initialPath
      : resolveDefaultOsuFolder();
  const candidateRealm = path.join(baseDir, 'client.realm');
  const defaultPath = fs.existsSync(candidateRealm) ? candidateRealm : baseDir;

  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Select osu!lazer client.realm or Exported JSON',
    defaultPath,
    properties: ['openFile'],
    filters: [
      { name: 'osu!lazer Library Files', extensions: ['realm', 'json'] },
      { name: 'All Files', extensions: ['*'] },
    ],
  });

  if (result.canceled || result.filePaths.length === 0) {
    return { canceled: true };
  }

  const filePath = result.filePaths[0];
  const fileName = path.basename(filePath);
  const folderPath = path.dirname(filePath);

  if (fileName.toLowerCase().endsWith('.json')) {
    const content = fs.readFileSync(filePath, 'utf8');
    return { canceled: false, kind: 'json', fileName, folderPath, content };
  }

  // Prefer server-side chunked parser for large client.realm files
  const backendRes = await callBackendAutoPull(folderPath);
  if (backendRes.found && fileName.toLowerCase() === 'client.realm') {
    return { canceled: false, kind: 'parsed', ...backendRes };
  }

  const buf = fs.readFileSync(filePath);
  return {
    canceled: false,
    kind: 'buffer',
    fileName,
    folderPath,
    buffer: new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength),
  };
});

ipcMain.handle('lsm:open-osu-folder', async (_event, folderPath) => {
  const target =
    typeof folderPath === 'string' && folderPath && fs.existsSync(folderPath)
      ? folderPath
      : resolveDefaultOsuFolder();
  if (!fs.existsSync(target)) return false;
  await shell.openPath(target);
  return true;
});

ipcMain.handle('lsm:open-external', async (_event, targetUrl) => {
  if (typeof targetUrl === 'string' && /^(https?|osu):\/\//i.test(targetUrl)) {
    await shell.openExternal(targetUrl);
    return true;
  }
  return false;
});

ipcMain.handle('lsm:check-update', async () => {
  const currentVersion = app.getVersion();
  const res = await fetch('https://api.github.com/repos/strykermason/Lazer-Song-Manager/releases/latest', {
    headers: { 'User-Agent': 'LazerSongManager' },
  });
  if (!res.ok) {
    throw new Error(`GitHub API returned ${res.status}`);
  }
  const data = await res.json();
  const latestVersion = String(data?.tag_name || '').replace(/^v/i, '').trim();
  const assets = Array.isArray(data?.assets) ? data.assets : [];
  const setupAsset =
    assets.find((a) => typeof a?.name === 'string' && /setup.*\.exe$/i.test(a.name)) ||
    assets.find((a) => typeof a?.name === 'string' && /\.exe$/i.test(a.name));

  const updateAvailable = Boolean(
    latestVersion &&
      setupAsset?.browser_download_url &&
      compareVersions(latestVersion, currentVersion) > 0
  );
  return {
    updateAvailable,
    currentVersion,
    latestVersion: latestVersion || currentVersion,
    downloadUrl: setupAsset?.browser_download_url || '',
    fileName: setupAsset?.name || 'LazerSongManager-Setup.exe',
  };
});

ipcMain.handle('lsm:install-update', async (_event, downloadUrl, fileName) => {
  if (!isAllowedUpdateUrl(downloadUrl)) {
    throw new Error('Refusing to install an update from an untrusted download URL.');
  }
  const { spawn } = require('child_process');
  const safeName = path.basename(String(fileName || 'LazerSongManager-Setup.exe'));
  if (!/\.exe$/i.test(safeName)) {
    throw new Error('Refusing to install an unexpected file type.');
  }
  const destPath = path.join(os.tmpdir(), safeName);
  const res = await fetch(downloadUrl, { headers: { 'User-Agent': 'LazerSongManager' } });
  if (!res.ok) throw new Error(`Download failed: ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(destPath, buf);

  const isSetup = /setup/i.test(safeName);
  // Silent NSIS installs skip the "run after finish" step unless the installer
  // is told to force it, so without --force-run the app installs and never
  // reopens. A portable .exe starts itself, so it needs no flag.
  const args = isSetup ? ['/S', '--force-run'] : [];
  const child = spawn(destPath, args, { detached: true, stdio: 'ignore' });
  child.unref();
  app.quit();
  return true;
});

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    try {
      const url = await startBackendIfNeeded();
      createWindow(url);
    } catch (err) {
      dialog.showErrorBox(
        'Lazer Song Manager Startup Error',
        err instanceof Error ? err.message : String(err)
      );
      app.quit();
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0 && serverBaseUrl) {
        createWindow(serverBaseUrl);
      }
    });
  });
}

app.on('window-all-closed', () => {
  if (embeddedServer) {
    try {
      embeddedServer.close();
    } catch {
      // Ignore close error
    }
    embeddedServer = null;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
