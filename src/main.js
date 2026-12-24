'use strict';

const path = require('node:path');
const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const { scan } = require('./core/scanner');
const { diffSnapshots, diffMemoryLayer } = require('./core/diff');
const { cleanupPlan } = require('./core/cleanup');
const { buildMemoryLayer } = require('./history/memory-layer');
const { RizzHistory, describeHistoryError } = require('./history/rizz-history');

// Session state. Snapshots stay in the main process; the renderer only
// receives summaries. The passphrase lives here, in memory, only while
// history is unlocked — it is never written to disk.
let currentSnapshot = null;
let previousSnapshot = null;
let currentPlan = null;
let history = null;

function historyFilePath() {
  return path.join(app.getPath('userData'), 'scan-history.rizz');
}

function summarize(snapshot, plan, diff) {
  return {
    rootLabel: snapshot.rootLabel,
    scannedAt: snapshot.scannedAt,
    totalBytes: snapshot.totalBytes,
    fileCount: snapshot.fileCount,
    errorCount: snapshot.errorCount,
    folders: snapshot.folders.slice(0, 100),
    extensions: snapshot.extensions.slice(0, 30),
    largestFiles: snapshot.largestFiles.slice(0, 50),
    tree: snapshot.tree,
    plan,
    diff,
  };
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#101418',
    title: 'Rizzbase Storage',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  window.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (history) history.close();
  if (process.platform !== 'darwin') app.quit();
});

ipcMain.handle('pick-folder', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Choose a folder or drive to scan',
    properties: ['openDirectory'],
  });
  return result.canceled ? null : result.filePaths[0];
});

ipcMain.handle('scan', async (event, root) => {
  if (!root) throw new Error('Choose a folder or drive first.');
  const snapshot = await scan(root, {
    onProgress: (count) => event.sender.send('scan-progress', count),
  });
  const plan = cleanupPlan(snapshot);

  let diff = null;
  if (currentSnapshot && currentSnapshot.root === snapshot.root) {
    previousSnapshot = currentSnapshot;
    diff = diffSnapshots(previousSnapshot, snapshot);
  } else if (history) {
    try {
      const latest = await history.latestScan();
      if (latest && latest.rootLabel === snapshot.rootLabel) {
        diff = diffMemoryLayer(latest, snapshot);
      }
    } catch {
      // History trouble must never block a scan result.
      diff = null;
    }
  }

  currentSnapshot = snapshot;
  currentPlan = plan;
  return summarize(snapshot, plan, diff);
});

ipcMain.handle('history-unlock', async (_event, passphrase) => {
  try {
    if (history) history.close();
    history = new RizzHistory(historyFilePath(), passphrase);
    const scans = await history.listScans();
    return {
      ok: true,
      scanCount: scans.length,
      latest: scans.length > 0
        ? { scannedAt: scans[scans.length - 1].scannedAt, rootLabel: scans[scans.length - 1].rootLabel }
        : null,
    };
  } catch (err) {
    history = null;
    return { ok: false, message: describeHistoryError(err) };
  }
});

ipcMain.handle('history-save', async () => {
  if (!history) return { ok: false, message: 'Unlock scan history with your passphrase first.' };
  if (!currentSnapshot) return { ok: false, message: 'Run a scan first, then save it to history.' };
  try {
    const diff = previousSnapshot && previousSnapshot.root === currentSnapshot.root
      ? diffSnapshots(previousSnapshot, currentSnapshot)
      : null;
    const layer = buildMemoryLayer(currentSnapshot, currentPlan, diff);
    await history.appendScan(layer);
    return { ok: true, message: 'Scan saved to encrypted history.' };
  } catch (err) {
    return { ok: false, message: describeHistoryError(err) };
  }
});

ipcMain.handle('history-lock', async () => {
  if (history) history.close();
  history = null;
  return { ok: true };
});
