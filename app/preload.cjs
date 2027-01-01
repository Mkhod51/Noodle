const { contextBridge, ipcRenderer, webUtils } = require('electron');

const ask = (channel) => (...args) => ipcRenderer.invoke(channel, ...args);

contextBridge.exposeInMainWorld('noodle', {
  load: () => ipcRenderer.invoke('store:all'),
  save: (key, value) => ipcRenderer.invoke('store:set', key, value),
  modules: Object.fromEntries(['list', 'add', 'read', 'text', 'write', 'bring', 'arrived', 'remove', 'update', 'show', 'choose', 'scanned', 'reading', 'keepReading'].map((name) => [name, ask(`module:${name}`)])),
  // How many of the files being added are in, { done, total }.
  onStep: (fn) => ipcRenderer.on('module:step', (_e, step) => fn(step)),
  // Where a file dropped on the page is on this Mac.
  pathOf: (file) => webUtils.getPathForFile(file),
  chatgpt: Object.fromEntries(['status', 'in', 'cancel', 'out', 'models', 'ask', 'stop'].map((name) => [name, ask(`chatgpt:${name}`)])),
  // The free model, for setting up a module on this Mac.
  mac: Object.fromEntries(['ask', 'embed', 'stop', 'awake'].map((name) => [name, ask(`mac:${name}`)])),
  onChatgptLength: (fn) => ipcRenderer.on('chatgpt:length', (_e, n) => fn(n)),
  claude: Object.fromEntries(['status', 'turn', 'install', 'open'].map((name) => [name, ask(`claude:${name}`)])),
  // Answers what Claude asks, one thing at a time.
  onClaude: (fn) => {
    ipcRenderer.on('claude:ask', async (_e, id, name, args) => ipcRenderer.send('claude:answer', id, await fn(name, args)));
    ipcRenderer.send('claude:ready');
  },
  aiStatus: () => ipcRenderer.invoke('ai:status'),
  aiKey: (who, key) => ipcRenderer.invoke('ai:key', who, key),
  aiAsk: (id, who, body) => ipcRenderer.invoke('ai:ask', id, who, body),
  aiWake: () => ipcRenderer.send('ai:wake'),
  aiStop: (id) => ipcRenderer.send('ai:stop', id),
  modelGet: (part) => ipcRenderer.invoke('model:get', part),
  modelPause: () => ipcRenderer.invoke('model:pause'),
  modelRemove: () => ipcRenderer.invoke('model:remove'),
  onModel: (fn) => ipcRenderer.on('model:status', (_e, status) => fn(status)),
  listenStart: (hints) => ipcRenderer.invoke('listen:start', hints),
  listenSound: (samples) => ipcRenderer.send('listen:sound', samples),
  listenStop: () => ipcRenderer.send('listen:stop'),
  listenAllow: () => ipcRenderer.send('listen:allow'),
  onListen: (fn) => ipcRenderer.on('listen:event', (_e, event) => fn(event)),
  scanPhone: () => ipcRenderer.invoke('scan:phone'),
  scanPhoto: (bytes) => ipcRenderer.invoke('scan:photo', bytes),
  // The words on a printed page, with where they are, read by macOS.
  scanRead: (bytes) => ipcRenderer.invoke('scan:read', bytes),
  scanStop: () => ipcRenderer.send('scan:stop'),
  onScan: (fn) => ipcRenderer.on('scan:event', (_e, event) => fn(event)),
  onAiText: (fn) => ipcRenderer.on('ai:text', (_e, id, text) => fn(id, text)),
  lectureOpen: (lecture) => ipcRenderer.invoke('lecture:open', lecture),
  lectureBounds: (bounds) => ipcRenderer.invoke('lecture:bounds', bounds),
  lectureHide: () => ipcRenderer.invoke('lecture:hide'),
  lectureClose: () => ipcRenderer.invoke('lecture:close'),
  lectureReload: () => ipcRenderer.invoke('lecture:reload'),
  lectureCard: (card) => ipcRenderer.invoke('lecture:card', card),
  lectureDrag: (move) => ipcRenderer.invoke('lecture:drag', move),
  lectureNow: () => ipcRenderer.invoke('lecture:now'),
  lectureAbout: () => ipcRenderer.invoke('lecture:about'),
  lectureKeep: (chat) => ipcRenderer.invoke('lecture:keep', chat),
  lectureSettings: () => ipcRenderer.invoke('lecture:settings'),
  onLectureState: (fn) => ipcRenderer.on('lecture:state', (_e, state) => fn(state)),
  onLectureCard: (fn) => ipcRenderer.on('lecture:card', (_e, card) => fn(card)),
  onCommand: (fn) => ipcRenderer.on('command', (_e, name) => fn(name)),
});
