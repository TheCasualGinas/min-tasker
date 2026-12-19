const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  platform: process.platform,
  isElectron: true,
  getDataDir: () => ipcRenderer.invoke('get-data-dir'),
  getDataDirStatus: () => ipcRenderer.invoke('get-data-dir-status'),
  chooseDataDir: () => ipcRenderer.invoke('choose-data-dir'),
  createDataDir: (folderName) => ipcRenderer.invoke('create-data-dir', folderName),
  openDataDir: () => ipcRenderer.invoke('open-data-dir'),
  loadLocalData: () => ipcRenderer.invoke('load-local-data'),
  saveLocalData: (data) => ipcRenderer.invoke('save-local-data', data),
  saveAttachment: (fileName, base64) => ipcRenderer.invoke('save-attachment', { fileName, base64 }),
  readAttachment: (fileName) => ipcRenderer.invoke('read-attachment', fileName),
  deleteAttachment: (fileName) => ipcRenderer.invoke('delete-attachment', fileName),
  downloadAttachment: (options) => ipcRenderer.invoke('download-attachment', options),
  copyImageAttachment: (options) => ipcRenderer.invoke('copy-image-attachment', options),
  openExternalUrl: (url) => ipcRenderer.invoke('open-external-url', url),
  onSyncDataUpdated: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on('sync-data-updated', listener);
    return () => ipcRenderer.removeListener('sync-data-updated', listener);
  },
  getAppVersion: () => ipcRenderer.invoke('get-app-version'),
  checkForUpdates: () => ipcRenderer.invoke('check-for-updates'),
  quitAndInstallUpdate: () => ipcRenderer.invoke('quit-and-install-update'),
  onUpdateStatus: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('update-status', listener);
    return () => ipcRenderer.removeListener('update-status', listener);
  },
  getZoomFactor: () => ipcRenderer.invoke('get-zoom-factor'),
  adjustZoom: (delta) => ipcRenderer.invoke('adjust-zoom', delta),
  onZoomChanged: (callback) => {
    const listener = (_event, factor) => callback(factor);
    ipcRenderer.on('zoom-changed', listener);
    return () => ipcRenderer.removeListener('zoom-changed', listener);
  }
});
