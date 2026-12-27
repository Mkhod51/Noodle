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
  lectureOpen: (lecture) => ipcRenderer.invoke('lecture:open', lecture),
  lectureBounds: (bounds) => ipcRenderer.invoke('lecture:bounds', bounds),
  lectureClose: () => ipcRenderer.invoke('lecture:close'),
  lectureReload: () => ipcRenderer.invoke('lecture:reload'),
  lectureCard: (card) => ipcRenderer.invoke('lecture:card', card),
  lectureDrag: (move) => ipcRenderer.invoke('lecture:drag', move),
  lectureNow: () => ipcRenderer.invoke('lecture:now'),
  onLectureState: (fn) => ipcRenderer.on('lecture:state', (_e, state) => fn(state)),
  onLectureCard: (fn) => ipcRenderer.on('lecture:card', (_e, card) => fn(card)),
  onCommand: (fn) => ipcRenderer.on('command', (_e, name) => fn(name)),
});
