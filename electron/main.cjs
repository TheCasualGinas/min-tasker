const { app, BrowserWindow, Menu, ipcMain, dialog, shell, screen, clipboard, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
let autoUpdater = null;
try {
  ({ autoUpdater } = require('electron-updater'));
} catch (err) {
  console.warn('electron-updater not available:', err?.message);
}

app.setName('Min Tasker');
if (process.platform === 'win32') {
  app.setAppUserModelId('com.mintasker.app');
}

let mainWindow = null;
let folderWatcher = null;
let folderPollInterval = null;
let watchDebounceTimer = null;
let lastSelfWriteTime = 0;
let lastSyncedSignature = '';
let lastFolderFingerprint = '';
const listFileMap = new Map(); // listId -> fileName inside current dataDir

function sanitizeFileName(name) {
  const cleaned = String(name || 'list')
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\.+$/, '');
  return cleaned || 'list';
}

function isIgnoredSyncFile(fileName) {
  if (!fileName || !fileName.toLowerCase().endsWith('.json')) return true;
  const lower = fileName.toLowerCase();
  if (lower === 'tasks.json' || lower === '_order.json') return true;
  if (fileName.startsWith('.')) return true;
  if (lower.includes('.sync-conflict-') || lower.includes('.tmp')) return true;
  return false;
}

function atomicWriteIfChanged(filePath, content) {
  try {
    if (fs.existsSync(filePath)) {
      const existing = fs.readFileSync(filePath, 'utf-8');
      if (existing === content) return false;
    }
    const tmpPath = `${filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, content, 'utf-8');
    fs.renameSync(tmpPath, filePath);
    return true;
  } catch (err) {
    console.error('Atomic write error:', filePath, err);
    return false;
  }
}

function sanitizeAttachmentFileName(name) {
  const base = path.basename(String(name || ''));
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^\.+/, '');
  return cleaned || `att-${Date.now()}.bin`;
}

function guessMimeTypeFromFileName(fileName) {
  const ext = path.extname(String(fileName || '')).toLowerCase();
  if (ext === '.webp') return 'image/webp';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.png') return 'image/png';
  if (ext === '.gif') return 'image/gif';
  if (ext === '.svg') return 'image/svg+xml';
  if (ext === '.webm') return 'audio/webm';
  if (ext === '.ogg') return 'audio/ogg';
  if (ext === '.m4a' || ext === '.mp4') return 'audio/mp4';
  if (ext === '.mp3') return 'audio/mpeg';
  if (ext === '.wav') return 'audio/wav';
  return 'application/octet-stream';
}

function normalizeAttachmentsForSync(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (let i = 0; i < raw.length; i++) {
    const a = raw[i];
    if (!a || typeof a !== 'object') continue;
    const type = a.type === 'link' || a.type === 'image' || a.type === 'audio' ? a.type : null;
    if (!type) continue;
    const att = {
      id: a.id ? String(a.id) : `att-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
      type,
      name: typeof a.name === 'string' ? a.name : type === 'link' ? String(a.url || 'Link') : 'Attachment',
      createdAt: typeof a.createdAt === 'string' && a.createdAt ? a.createdAt : new Date().toISOString(),
    };
    if (typeof a.url === 'string' && a.url) att.url = a.url;
    if (typeof a.fileName === 'string' && a.fileName) att.fileName = a.fileName;
    if (typeof a.mimeType === 'string' && a.mimeType) att.mimeType = a.mimeType;
    if (typeof a.durationSec === 'number' && Number.isFinite(a.durationSec) && a.durationSec >= 0) {
      att.durationSec = a.durationSec;
    }
    if (typeof a.dataUrl === 'string' && a.dataUrl) att.dataUrl = a.dataUrl;
    out.push(att);
  }
  return out;
}

function normalizeTaskForSync(t, listId, index) {
  const id = t && t.id ? String(t.id) : `task-${listId}-${index}-${Math.random().toString(36).slice(2, 6)}`;
  const isDivider = t?.type === 'divider';
  const rawTitle = typeof t?.title === 'string' ? t.title : '';
  const normalized = {
    id,
    title: isDivider ? (rawTitle.trim() === '---' ? '' : rawTitle) : rawTitle,
    completed: isDivider ? false : Boolean(t?.completed),
    listId,
    notes: isDivider ? '' : typeof t?.notes === 'string' ? t.notes : '',
    subtasks: isDivider
      ? []
      : Array.isArray(t?.subtasks)
      ? t.subtasks.filter(Boolean).map((st, idx) => normalizeTaskForSync(st, listId, idx))
      : [],
    createdAt: t?.createdAt || new Date().toISOString(),
  };
  if (isDivider) normalized.type = 'divider';
  if (!isDivider) {
    if (t?.pinned) {
      normalized.pinned = true;
      if (typeof t?.pinnedAt === 'string' && t.pinnedAt) normalized.pinnedAt = t.pinnedAt;
    }
    const attachments = normalizeAttachmentsForSync(t?.attachments);
    if (attachments.length > 0) normalized.attachments = attachments;
  }
  if (typeof t?.originListId === 'string' && t.originListId) normalized.originListId = t.originListId;
  if (typeof t?.originListName === 'string' && t.originListName) normalized.originListName = t.originListName;
  if (Array.isArray(t?.originPath) && t.originPath.length > 0) {
    normalized.originPath = t.originPath.map(String);
  }
  return normalized;
}

function migrateLegacyTasksJsonIfNeeded(currentDir) {
  const legacyFile = path.join(currentDir, 'tasks.json');
  if (!fs.existsSync(legacyFile)) return false;

  const existingListFiles = fs.readdirSync(currentDir).filter((f) => !isIgnoredSyncFile(f));
  if (existingListFiles.length > 0) return false;

  try {
    const raw = fs.readFileSync(legacyFile, 'utf-8');
    const parsed = JSON.parse(raw);
    const lists = Array.isArray(parsed?.lists) ? parsed.lists : [];
    const tasks = Array.isArray(parsed?.tasks) ? parsed.tasks : [];

    if (lists.length === 0 && tasks.length === 0) return false;

    const effectiveLists = lists.length > 0 ? lists : [{ id: 'list-default', name: 'Tasks', description: '' }];
    saveFolderData(currentDir, { lists: effectiveLists, tasks });

    // Keep backup of legacy tasks.json so user never loses data
    const backupFile = path.join(currentDir, 'tasks.json.bak');
    if (!fs.existsSync(backupFile)) {
      fs.renameSync(legacyFile, backupFile);
    }
    return true;
  } catch (err) {
    console.error('Error migrating legacy tasks.json:', err);
    return false;
  }
}

function loadFolderData(currentDir) {
  try {
    if (!fs.existsSync(currentDir)) return null;

    migrateLegacyTasksJsonIfNeeded(currentDir);

    const files = fs.readdirSync(currentDir).filter((f) => !isIgnoredSyncFile(f));
    if (files.length === 0) return null;

    // Read optional list order
    let listOrder = [];
    const orderFile = path.join(currentDir, '_order.json');
    if (fs.existsSync(orderFile)) {
      try {
        const orderParsed = JSON.parse(fs.readFileSync(orderFile, 'utf-8'));
        if (Array.isArray(orderParsed?.listOrder)) {
          listOrder = orderParsed.listOrder.map(String);
        }
      } catch (e) {}
    }

    listFileMap.clear();
    const loadedEntries = [];

    for (const fileName of files) {
      const fullPath = path.join(currentDir, fileName);
      try {
        const stat = fs.statSync(fullPath);
        if (!stat.isFile()) continue;

        const raw = fs.readFileSync(fullPath, 'utf-8');
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') continue;

        const baseName = fileName.replace(/\.json$/i, '');
        const listId = parsed.id ? String(parsed.id) : `list-${baseName}`;
        const listName = typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : baseName;
        const description = typeof parsed.description === 'string' ? parsed.description : '';
        const listAttachments = normalizeAttachmentsForSync(parsed.attachments);
        const rawTasks = Array.isArray(parsed.tasks) ? parsed.tasks : [];
        const normalizedTasks = rawTasks
          .filter(Boolean)
          .map((t, idx) => normalizeTaskForSync(t, listId, idx));

        const listObj = { id: listId, name: listName, description };
        if (listAttachments.length > 0) {
          listObj.attachments = listAttachments;
        }

        listFileMap.set(listId, fileName);
        loadedEntries.push({
          list: listObj,
          tasks: normalizedTasks,
          mtimeMs: stat.mtimeMs,
          fileName,
        });
      } catch (err) {
        console.error(`Skipping invalid list file "${fileName}":`, err);
      }
    }

    if (loadedEntries.length === 0) return null;

    // Sort by _order.json first; newly dropped files appear after in alphabetical/mtime order
    const orderIndexMap = new Map(listOrder.map((id, idx) => [id, idx]));
    loadedEntries.sort((a, b) => {
      const idxA = orderIndexMap.has(a.list.id) ? orderIndexMap.get(a.list.id) : Number.MAX_SAFE_INTEGER;
      const idxB = orderIndexMap.has(b.list.id) ? orderIndexMap.get(b.list.id) : Number.MAX_SAFE_INTEGER;
      if (idxA !== idxB) return idxA - idxB;
      return a.fileName.localeCompare(b.fileName);
    });

    const lists = loadedEntries.map((e) => e.list);
    const tasks = loadedEntries.flatMap((e) => e.tasks);
    const result = { lists, tasks };
    lastSyncedSignature = JSON.stringify(result);
    lastFolderFingerprint = getFolderStatFingerprint(currentDir);
    return result;
  } catch (err) {
    console.error('Error loading sync folder:', err);
    return null;
  }
}

function saveFolderData(currentDir, data) {
  try {
    if (!fs.existsSync(currentDir)) {
      fs.mkdirSync(currentDir, { recursive: true });
    }

    const lists = Array.isArray(data?.lists) ? data.lists : [];
    const tasks = Array.isArray(data?.tasks) ? data.tasks : [];

    lastSelfWriteTime = Date.now();

    const activeListIds = new Set(lists.map((l) => l.id));
    const usedFileNames = new Set();

    // Reserve already-mapped filenames for active lists
    for (const list of lists) {
      const mapped = listFileMap.get(list.id);
      if (mapped) usedFileNames.add(mapped.toLowerCase());
    }

    // Write each list into its own .json file (only if changed)
    for (const list of lists) {
      let fileName = listFileMap.get(list.id);
      if (!fileName) {
        const base = sanitizeFileName(list.name);
        let candidate = `${base}.json`;
        if (usedFileNames.has(candidate.toLowerCase()) || fs.existsSync(path.join(currentDir, candidate))) {
          const shortId = String(list.id).replace(/[^a-zA-Z0-9]/g, '').slice(-5) || Date.now().toString(36);
          candidate = `${base}-${shortId}.json`;
        }
        fileName = candidate;
        listFileMap.set(list.id, fileName);
        usedFileNames.add(fileName.toLowerCase());
      }

      const listTasks = tasks.filter((t) => t.listId === list.id);
      const listAttachments = normalizeAttachmentsForSync(list.attachments);
      const payload = {
        id: list.id,
        name: list.name,
        description: list.description || '',
        ...(listAttachments.length > 0 ? { attachments: listAttachments } : {}),
        tasks: listTasks,
      };
      const filePath = path.join(currentDir, fileName);
      atomicWriteIfChanged(filePath, JSON.stringify(payload, null, 2));
    }

    // Remove files belonging to lists that were deleted in-app
    for (const [mappedId, mappedFile] of Array.from(listFileMap.entries())) {
      if (!activeListIds.has(mappedId)) {
        const fullPath = path.join(currentDir, mappedFile);
        try {
          if (fs.existsSync(fullPath)) {
            fs.unlinkSync(fullPath);
          }
        } catch (err) {
          console.error('Error removing deleted list file:', fullPath, err);
        }
        listFileMap.delete(mappedId);
      }
    }

    // Save list order metadata
    const orderFile = path.join(currentDir, '_order.json');
    atomicWriteIfChanged(orderFile, JSON.stringify({ listOrder: lists.map((l) => l.id) }, null, 2));

    lastSyncedSignature = JSON.stringify({ lists, tasks });
    lastFolderFingerprint = getFolderStatFingerprint(currentDir);
    lastSelfWriteTime = Date.now();
    return true;
  } catch (err) {
    console.error('Error saving sync folder:', err);
    return false;
  }
}

function getFolderStatFingerprint(dir) {
  try {
    if (!dir || !fs.existsSync(dir)) return '';
    const entries = fs
      .readdirSync(dir)
      .filter((f) => {
        const lower = f.toLowerCase();
        if (!lower.endsWith('.json')) return false;
        if (f.startsWith('.') || lower.includes('.tmp') || lower.includes('.sync-conflict-')) return false;
        return true;
      })
      .sort();

    return entries
      .map((name) => {
        try {
          const st = fs.statSync(path.join(dir, name));
          return `${name}:${Math.floor(st.mtimeMs)}:${st.size}`;
        } catch {
          return name;
        }
      })
      .join('|');
  } catch {
    return '';
  }
}

function checkAndSyncFromDisk(force = false) {
  if (!force && Date.now() - lastSelfWriteTime < 1000) return;
  const activeDir = getConfiguredDataDir();
  if (!activeDir || !fs.existsSync(activeDir)) return;

  const fp = getFolderStatFingerprint(activeDir);
  if (!force && fp === lastFolderFingerprint) return;

  lastFolderFingerprint = fp;
  const prevSig = lastSyncedSignature;
  const freshData = loadFolderData(activeDir);
  if (freshData && lastSyncedSignature !== prevSig && mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('sync-data-updated', freshData);
  }
}

function setupFolderWatcher() {
  if (folderWatcher) {
    try {
      folderWatcher.close();
    } catch (e) {}
    folderWatcher = null;
  }
  if (folderPollInterval) {
    clearInterval(folderPollInterval);
    folderPollInterval = null;
  }

  const currentDir = getConfiguredDataDir();
  if (!currentDir || !fs.existsSync(currentDir)) {
    return;
  }

  lastFolderFingerprint = getFolderStatFingerprint(currentDir);

  try {
    folderWatcher = fs.watch(currentDir, { persistent: false }, (_eventType, fileName) => {
      if (fileName) {
        const lower = String(fileName).toLowerCase();
        if (lower.includes('.tmp') || lower.startsWith('.')) return;
      }

      // Ignore events triggered by our own save
      if (Date.now() - lastSelfWriteTime < 1000) return;

      if (watchDebounceTimer) clearTimeout(watchDebounceTimer);
      watchDebounceTimer = setTimeout(() => {
        checkAndSyncFromDisk(false);
      }, 350);
    });
  } catch (err) {
    console.error('Error setting up folder watcher:', err);
  }

  // Lightweight fallback poll every 2.5s (handles Linux Syncthing atomic renames & mounted folders reliably)
  folderPollInterval = setInterval(() => {
    checkAndSyncFromDisk(false);
  }, 2500);
}

// Config file storing per-device settings (Vault path, UI zoom factor)
function getConfigFile() {
  const userDir = app.getPath('userData');
  return path.join(userDir, 'config.json');
}

function readConfig() {
  try {
    const cfgPath = getConfigFile();
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch (err) {
    console.error('Error reading config:', err);
  }
  return {};
}

function writeConfig(patch) {
  try {
    const cfgPath = getConfigFile();
    const userDir = path.dirname(cfgPath);
    if (!fs.existsSync(userDir)) fs.mkdirSync(userDir, { recursive: true });
    const next = { ...readConfig(), ...patch };
    fs.writeFileSync(cfgPath, JSON.stringify(next, null, 2), 'utf-8');
  } catch (err) {
    console.error('Error writing config:', err);
  }
}

// Returns the user-configured Vault folder ONLY if configured and still present on disk
function getConfiguredDataDir() {
  const cfg = readConfig();
  if (cfg.dataDir && typeof cfg.dataDir === 'string' && fs.existsSync(cfg.dataDir)) {
    return cfg.dataDir;
  }
  return null;
}

function getDataDir() {
  return getConfiguredDataDir() || '';
}

function setDataDir(newDir) {
  writeConfig({ dataDir: newDir });
}

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 1.5;
const ZOOM_STEP = 0.05;

function clampZoom(val) {
  const num = typeof val === 'number' && !Number.isNaN(val) ? val : 1.0;
  return Math.round(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, num)) * 100) / 100;
}

function getSavedZoomFactor() {
  const cfg = readConfig();
  return clampZoom(typeof cfg.zoomFactor === 'number' ? cfg.zoomFactor : 1.0);
}

function applyZoomFactor(nextFactor, notifyRenderer = true) {
  const clamped = clampZoom(nextFactor);
  writeConfig({ zoomFactor: clamped });
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.setZoomFactor(clamped);
    if (notifyRenderer) {
      mainWindow.webContents.send('zoom-changed', clamped);
    }
  }
  return clamped;
}

function getSavedWindowBounds() {
  const cfg = readConfig();
  const saved = cfg.windowBounds;
  const fallback = { width: 1240, height: 820, isMaximized: false };
  if (!saved || typeof saved !== 'object') return fallback;

  const width = typeof saved.width === 'number' && saved.width >= 780 ? Math.round(saved.width) : 1240;
  const height = typeof saved.height === 'number' && saved.height >= 520 ? Math.round(saved.height) : 820;
  const isMaximized = Boolean(saved.isMaximized);

  if (typeof saved.x === 'number' && typeof saved.y === 'number') {
    const x = Math.round(saved.x);
    const y = Math.round(saved.y);
    const displays = screen.getAllDisplays();
    const isVisible = displays.some((d) => {
      const area = d.workArea;
      return x < area.x + area.width - 80 && x + width > area.x + 80 && y < area.y + area.height - 60 && y + height > area.y + 40;
    });
    if (isVisible) {
      return { width, height, x, y, isMaximized };
    }
  }
  return { width, height, isMaximized };
}

let saveWindowBoundsTimer = null;
function persistWindowBounds(immediate = false) {
  const saveNow = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const isMaximized = mainWindow.isMaximized();
    const bounds = isMaximized ? mainWindow.getNormalBounds() : mainWindow.getBounds();
    if (!bounds || bounds.width < 780 || bounds.height < 520) return;
    writeConfig({
      windowBounds: {
        x: Math.round(bounds.x),
        y: Math.round(bounds.y),
        width: Math.round(bounds.width),
        height: Math.round(bounds.height),
        isMaximized,
      },
    });
  };
  if (saveWindowBoundsTimer) {
    clearTimeout(saveWindowBoundsTimer);
    saveWindowBoundsTimer = null;
  }
  if (immediate) {
    saveNow();
  } else {
    saveWindowBoundsTimer = setTimeout(saveNow, 250);
  }
}

function createWindow() {
  const savedBounds = getSavedWindowBounds();
  mainWindow = new BrowserWindow({
    width: savedBounds.width,
    height: savedBounds.height,
    ...(typeof savedBounds.x === 'number' && typeof savedBounds.y === 'number'
      ? { x: savedBounds.x, y: savedBounds.y }
      : {}),
    minWidth: 780,
    minHeight: 520,
    backgroundColor: '#000000',
    title: 'Min Tasker',
    icon: path.join(__dirname, process.platform === 'win32' ? '../public/icon.ico' : '../public/icon.png'),
    show: false,
    frame: true,
    autoHideMenuBar: true,
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#000000',
      symbolColor: '#8E8E8E',
      height: 34
    },
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
      backgroundThrottling: false,
      spellcheck: false
    }
  });

  const isDev = !app.isPackaged && process.env.NODE_ENV === 'development';
  const indexPath = path.join(__dirname, '../dist/index.html');

  // Allow microphone audio recording in Electron renderer
  mainWindow.webContents.session.setPermissionRequestHandler((_webContents, permission, callback) => {
    if (permission === 'media' || permission === 'clipboard-read' || permission === 'clipboard-sanitized-write') {
      callback(true);
    } else {
      callback(false);
    }
  });

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173').catch(() => {
      mainWindow.loadFile(indexPath);
    });
  } else {
    mainWindow.loadFile(indexPath);
  }

  // Restore per-device zoom factor once page loads
  mainWindow.webContents.on('did-finish-load', () => {
    const savedZoom = getSavedZoomFactor();
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.setZoomFactor(savedZoom);
    }
  });

  // DevTools & UI Zoom shortcuts (F12, Ctrl+Shift+I, Ctrl +/-/0)
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;

    if (input.key === 'F12' || (input.control && input.shift && input.key.toLowerCase() === 'i')) {
      mainWindow.webContents.toggleDevTools();
      event.preventDefault();
      return;
    }

    if ((input.control || input.meta) && !input.alt) {
      const current = mainWindow.webContents.getZoomFactor();
      if (input.key === '+' || input.key === '=' || input.code === 'Equal' || input.code === 'NumpadAdd') {
        applyZoomFactor(current + ZOOM_STEP, true);
        event.preventDefault();
        return;
      }
      if (input.key === '-' || input.key === '_' || input.code === 'Minus' || input.code === 'NumpadSubtract') {
        applyZoomFactor(current - ZOOM_STEP, true);
        event.preventDefault();
        return;
      }
      if (input.key === '0' || input.code === 'Digit0' || input.code === 'Numpad0') {
        applyZoomFactor(1.0, true);
        event.preventDefault();
        return;
      }
    }
  });

  // Error logging
  const logDir = app.getPath('userData');
  const crashLog = path.join(logDir, 'app.log');
  const appendLog = (msg) => {
    try {
      fs.appendFileSync(crashLog, `[${new Date().toISOString()}] ${msg}\n`);
    } catch (e) {}
  };

  mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription, validatedURL) => {
    appendLog(`Failed to load: ${errorCode} ${errorDescription} (${validatedURL})`);
    mainWindow.loadFile(indexPath);
  });

  mainWindow.webContents.on('console-message', (event, level, message, line, sourceId) => {
    if (level >= 2) {
      appendLog(`[Console Level ${level}] ${message} (${sourceId}:${line})`);
    }
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.setMenuBarVisibility(false);
    if (savedBounds.isMaximized) {
      mainWindow.maximize();
    }
    mainWindow.show();
  });

  mainWindow.on('focus', () => {
    checkAndSyncFromDisk(false);
  });

  mainWindow.on('resize', () => {
    persistWindowBounds(false);
  });

  mainWindow.on('move', () => {
    persistWindowBounds(false);
  });

  mainWindow.on('maximize', () => {
    persistWindowBounds(true);
    mainWindow.webContents.invalidate();
  });

  mainWindow.on('unmaximize', () => {
    persistWindowBounds(true);
    mainWindow.webContents.invalidate();
  });

  mainWindow.on('close', () => {
    persistWindowBounds(true);
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// IPC Handlers for Data Sync Folder (Vault)
ipcMain.handle('get-data-dir', async () => {
  return getConfiguredDataDir() || '';
});

ipcMain.handle('get-data-dir-status', async () => {
  const dir = getConfiguredDataDir();
  return { configured: Boolean(dir), dataDir: dir };
});

ipcMain.handle('choose-data-dir', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Open Existing Min Tasker Data Folder',
    properties: ['openDirectory', 'createDirectory']
  });

  if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
    return null;
  }

  const selectedDir = result.filePaths[0];
  setDataDir(selectedDir);
  listFileMap.clear();
  lastSyncedSignature = '';
  setupFolderWatcher();
  return selectedDir;
});

ipcMain.handle('create-data-dir', async (_event, folderName) => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Choose Where to Create New Data Folder',
    properties: ['openDirectory', 'createDirectory']
  });

  if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
    return null;
  }

  const parentDir = result.filePaths[0];
  const safeName = sanitizeFileName(folderName || 'Min-Tasker Data');
  const newDir = path.join(parentDir, safeName);

  try {
    if (!fs.existsSync(newDir)) {
      fs.mkdirSync(newDir, { recursive: true });
    }
    setDataDir(newDir);
    listFileMap.clear();
    lastSyncedSignature = '';
    setupFolderWatcher();
    return newDir;
  } catch (err) {
    console.error('Error creating new data folder:', err);
    return null;
  }
});

ipcMain.handle('open-data-dir', async () => {
  const currentDir = getConfiguredDataDir();
  if (currentDir && fs.existsSync(currentDir)) {
    shell.openPath(currentDir);
  }
  return true;
});

ipcMain.handle('load-local-data', async () => {
  const currentDir = getConfiguredDataDir();
  if (!currentDir) return null;
  return loadFolderData(currentDir);
});

ipcMain.handle('save-local-data', async (event, data) => {
  const currentDir = getConfiguredDataDir();
  if (!currentDir) return false;
  return saveFolderData(currentDir, data);
});

// Cross-platform Syncthing-compatible attachments stored under <Vault>/_attachments/
ipcMain.handle('save-attachment', async (_event, payload) => {
  try {
    const currentDir = getConfiguredDataDir();
    if (!currentDir || !payload?.fileName || typeof payload?.base64 !== 'string') return false;
    const safeName = sanitizeAttachmentFileName(payload.fileName);
    const attDir = path.join(currentDir, '_attachments');
    if (!fs.existsSync(attDir)) {
      fs.mkdirSync(attDir, { recursive: true });
    }
    const targetPath = path.join(attDir, safeName);
    const tmpPath = `${targetPath}.${process.pid}.tmp`;
    const buf = Buffer.from(payload.base64, 'base64');
    fs.writeFileSync(tmpPath, buf);
    fs.renameSync(tmpPath, targetPath);
    return true;
  } catch (err) {
    console.error('save-attachment error:', err);
    return false;
  }
});

ipcMain.handle('read-attachment', async (_event, fileName) => {
  try {
    const currentDir = getConfiguredDataDir();
    if (!currentDir || !fileName) return null;
    const safeName = sanitizeAttachmentFileName(fileName);
    const targetPath = path.join(currentDir, '_attachments', safeName);
    if (!fs.existsSync(targetPath)) return null;
    const buf = fs.readFileSync(targetPath);
    return {
      base64: buf.toString('base64'),
      mimeType: guessMimeTypeFromFileName(safeName),
    };
  } catch (err) {
    console.error('read-attachment error:', err);
    return null;
  }
});

ipcMain.handle('delete-attachment', async (_event, fileName) => {
  try {
    const currentDir = getConfiguredDataDir();
    if (!currentDir || !fileName) return false;
    const safeName = sanitizeAttachmentFileName(fileName);
    const targetPath = path.join(currentDir, '_attachments', safeName);
    if (fs.existsSync(targetPath)) {
      fs.unlinkSync(targetPath);
    }
    return true;
  } catch (err) {
    console.error('delete-attachment error:', err);
    return false;
  }
});

function resolveAttachmentBuffer(payload) {
  if (payload?.fileName) {
    const currentDir = getConfiguredDataDir();
    if (currentDir) {
      const safeName = sanitizeAttachmentFileName(payload.fileName);
      const targetPath = path.join(currentDir, '_attachments', safeName);
      if (fs.existsSync(targetPath)) {
        return fs.readFileSync(targetPath);
      }
    }
  }
  if (typeof payload?.dataUrl === 'string' && payload.dataUrl.includes(',')) {
    const base64 = payload.dataUrl.slice(payload.dataUrl.indexOf(',') + 1);
    return Buffer.from(base64, 'base64');
  }
  return null;
}

ipcMain.handle('download-attachment', async (_event, payload) => {
  try {
    const buf = resolveAttachmentBuffer(payload);
    if (!buf) return { ok: false };
    const downloadsDir = app.getPath('downloads');
    if (!fs.existsSync(downloadsDir)) {
      fs.mkdirSync(downloadsDir, { recursive: true });
    }
    const rawSuggested = sanitizeAttachmentFileName(
      payload?.suggestedName || payload?.fileName || `attachment-${Date.now()}.bin`
    );
    const parsed = path.parse(rawSuggested);
    let candidate = rawSuggested;
    let counter = 1;
    while (fs.existsSync(path.join(downloadsDir, candidate))) {
      candidate = `${parsed.name} (${counter})${parsed.ext}`;
      counter++;
    }
    fs.writeFileSync(path.join(downloadsDir, candidate), buf);
    return { ok: true, savedName: candidate };
  } catch (err) {
    console.error('download-attachment error:', err);
    return { ok: false };
  }
});

ipcMain.handle('copy-image-attachment', async (_event, payload) => {
  try {
    const buf = resolveAttachmentBuffer(payload);
    if (!buf) return false;
    const img = nativeImage.createFromBuffer(buf);
    if (img.isEmpty()) return false;
    clipboard.writeImage(img);
    return true;
  } catch (err) {
    console.error('copy-image-attachment error:', err);
    return false;
  }
});

ipcMain.handle('open-external-url', async (_event, rawUrl) => {
  try {
    if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    await shell.openExternal(parsed.toString());
    return true;
  } catch (err) {
    console.error('open-external-url error:', err);
    return false;
  }
});

// App version & Auto-Updater IPC
function sendUpdateStatus(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('update-status', payload);
  }
}

function setupAutoUpdater() {
  if (!autoUpdater || !app.isPackaged) return;

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('checking-for-update', () => {
    sendUpdateStatus({ status: 'checking' });
  });

  autoUpdater.on('update-available', (info) => {
    sendUpdateStatus({ status: 'available', version: info?.version || '' });
  });

  autoUpdater.on('update-not-available', (info) => {
    sendUpdateStatus({ status: 'not-available', version: info?.version || app.getVersion() });
  });

  autoUpdater.on('download-progress', (progress) => {
    sendUpdateStatus({
      status: 'downloading',
      percent: Math.round(progress?.percent || 0),
    });
  });

  autoUpdater.on('update-downloaded', (info) => {
    sendUpdateStatus({ status: 'downloaded', version: info?.version || '' });
  });

  autoUpdater.on('error', (err) => {
    sendUpdateStatus({ status: 'error', message: err?.message || 'Update check failed' });
  });

  // Silent background check 4 seconds after launch
  setTimeout(() => {
    autoUpdater.checkForUpdates().catch(() => {});
  }, 4000);
}

ipcMain.handle('get-app-version', async () => {
  return app.getVersion();
});

ipcMain.handle('get-zoom-factor', async () => {
  return getSavedZoomFactor();
});

ipcMain.handle('adjust-zoom', async (_event, delta) => {
  if (!mainWindow || mainWindow.isDestroyed()) return 1.0;
  if (delta === 0) return applyZoomFactor(1.0, true);
  const current = mainWindow.webContents.getZoomFactor();
  return applyZoomFactor(current + (delta > 0 ? ZOOM_STEP : -ZOOM_STEP), true);
});

ipcMain.handle('check-for-updates', async () => {
  if (!autoUpdater || !app.isPackaged) {
    return { status: 'dev', version: app.getVersion() };
  }
  if (process.platform === 'linux' && !process.env.APPIMAGE) {
    return { status: 'unsupported', message: 'Use AppImage on Linux for auto-update' };
  }
  const updateConfigPath = path.join(process.resourcesPath || '', 'app-update.yml');
  if (!fs.existsSync(updateConfigPath)) {
    return { status: 'unconfigured', message: 'Build via GitHub Actions to enable auto-update' };
  }
  try {
    const result = await autoUpdater.checkForUpdates();
    if (!result) {
      return { status: 'not-available', version: app.getVersion() };
    }
    return { status: 'checking' };
  } catch (err) {
    return { status: 'error', message: err?.message || 'Update check failed' };
  }
});

ipcMain.handle('quit-and-install-update', async () => {
  if (autoUpdater && app.isPackaged) {
    autoUpdater.quitAndInstall(false, true);
  }
  return true;
});

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  createWindow();
  setupFolderWatcher();
  setupAutoUpdater();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('will-quit', () => {
  if (folderWatcher) {
    try {
      folderWatcher.close();
    } catch (e) {}
  }
  if (folderPollInterval) {
    clearInterval(folderPollInterval);
    folderPollInterval = null;
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
