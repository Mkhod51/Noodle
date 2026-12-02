const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('noodle', {
  load: () => ipcRenderer.invoke('store:all'),
  save: (key, value) => ipcRenderer.invoke('store:set', key, value),
  assetsStatus: () => ipcRenderer.invoke('assets:status'),
  assetsInstall: () => ipcRenderer.invoke('assets:install'),
  onCommand: (fn) => ipcRenderer.on('command', (_e, name) => fn(name)),
});
