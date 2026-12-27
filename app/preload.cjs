const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('noodle', {
  load: () => ipcRenderer.invoke('store:all'),
  save: (key, value) => ipcRenderer.invoke('store:set', key, value),
  assetsStatus: () => ipcRenderer.invoke('assets:status'),
  assetsInstall: () => ipcRenderer.invoke('assets:install'),
  aiStatus: () => ipcRenderer.invoke('ai:status'),
  aiKey: (key) => ipcRenderer.invoke('ai:key', key),
  aiAsk: (id, body) => ipcRenderer.invoke('ai:ask', id, body),
  aiStop: (id) => ipcRenderer.send('ai:stop', id),
  // Only a Mac has dictation of its own.
  dictate: process.platform === 'darwin' ? () => ipcRenderer.invoke('dictate') : null,
  onAiText: (fn) => ipcRenderer.on('ai:text', (_e, id, text) => fn(id, text)),
  onCommand: (fn) => ipcRenderer.on('command', (_e, name) => fn(name)),
});
