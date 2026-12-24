'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('storage', {
  pickFolder: () => ipcRenderer.invoke('pick-folder'),
  scan: (root) => ipcRenderer.invoke('scan', root),
  onScanProgress: (callback) => ipcRenderer.on('scan-progress', (_event, count) => callback(count)),
  unlockHistory: (passphrase) => ipcRenderer.invoke('history-unlock', passphrase),
  saveToHistory: () => ipcRenderer.invoke('history-save'),
  lockHistory: () => ipcRenderer.invoke('history-lock'),
});
