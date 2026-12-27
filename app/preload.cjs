const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('noodle', {
  load: () => ipcRenderer.invoke('store:all'),
  save: (key, value) => ipcRenderer.invoke('store:set', key, value),
  assetsStatus: () => ipcRenderer.invoke('assets:status'),
  assetsInstall: () => ipcRenderer.invoke('assets:install'),
  aiStatus: () => ipcRenderer.invoke('ai:status'),
  aiKey: (who, key) => ipcRenderer.invoke('ai:key', who, key),
  aiAsk: (id, who, body) => ipcRenderer.invoke('ai:ask', id, who, body),
  aiWake: () => ipcRenderer.send('ai:wake'),
  aiStop: (id) => ipcRenderer.send('ai:stop', id),
  modelGet: (part) => ipcRenderer.invoke('model:get', part),
  modelPause: () => ipcRenderer.invoke('model:pause'),
  modelRemove: () => ipcRenderer.invoke('model:remove'),
  onModel: (fn) => ipcRenderer.on('model:status', (_e, status) => fn(status)),
  // Only a Mac has dictation of its own.
  dictate: process.platform === 'darwin' ? () => ipcRenderer.invoke('dictate') : null,
  onAiText: (fn) => ipcRenderer.on('ai:text', (_e, id, text) => fn(id, text)),
  onCommand: (fn) => ipcRenderer.on('command', (_e, name) => fn(name)),
});
