const { app, BrowserWindow, Menu, protocol, net, ipcMain, safeStorage, shell, systemPreferences } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const { createStore } = require('./main/store.cjs');
const { createAssets } = require('./main/assets.cjs');
const { createOnline } = require('./main/online.cjs');
const { createModel } = require('./main/model.cjs');
const { createEngine } = require('./main/engine.cjs');
const { createAsking, COMPANIES } = require('./main/asking.cjs');
const { createListening } = require('./main/listening.cjs');
const { createScanning } = require('./main/scanning.cjs');
const { inside } = require('./main/paths.cjs');
const { buildMenu } = require('./main/menu.cjs');
const { WebContentsView, session } = require('electron');
const { createLectures } = require('./main/lectures.cjs');

const ROOT = path.join(__dirname, '..');

protocol.registerSchemesAsPrivileged([
  { scheme: 'noodle', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);

if (process.env.NOODLE_DATA) app.setPath('userData', process.env.NOODLE_DATA);

let win = null;
let store = null;
let assets = null;
let online = null;
let model = null;
let engine = null;
let lectures = null;
let listening = null;
let scanning = null;
// Whether this copy of Noodle has something to run the free model with.
let canRun = false;

function createAssistant() {
  const userData = app.getPath('userData');
  const fetch = (url, options) => net.fetch(url, options);
  // Tests can put stand-ins in the companies' places, and use a small model. The built app ignores all of this.
  const env = app.isPackaged ? {} : process.env;
  online = createOnline({ dir: userData, safeStorage, fetch, bases: { gemini: env.NOODLE_GEMINI, openai: env.NOODLE_OPENAI, claude: env.NOODLE_CLAUDE } });
  const bin = app.isPackaged ? path.join(process.resourcesPath, 'engine', 'llama-server') : env.NOODLE_ENGINE;
  canRun = !!bin && fs.existsSync(bin);
  model = createModel({
    dir: path.join(userData, 'model'),
    fetch,
    files: env.NOODLE_MODEL ? JSON.parse(fs.readFileSync(env.NOODLE_MODEL, 'utf8')) : undefined,
    onChange: (status) => {
      if (win && !win.isDestroyed()) win.webContents.send('model:status', status);
      lectures?.toCard('model:status', status);
    },
  });
  engine = createEngine({ bin, model, spawn });
}

function handleAssistant() {
  ipcMain.handle('ai:status', async () => ({ keys: online.status(), mac: canRun ? await model.status() : null }));
  ipcMain.handle('ai:key', (_e, who, key) => (COMPANIES.includes(who) ? online.setKey(who, key) : { ok: false, why: 'other' }));
  const asking = createAsking({ engine, online, canRun: () => canRun, from: (sender) => lectures.from(sender) });
  ipcMain.handle('ai:ask', (e, id, who, body) => asking.ask(e.sender, id, who, body));
  ipcMain.on('ai:wake', () => { if (canRun) engine.wake(); });
  ipcMain.on('ai:stop', (e, id) => asking.stop(e.sender, id));
  ipcMain.handle('model:get', (_e, part) => (canRun && ['model', 'pages'].includes(part) ? model.get(part) : { ok: false, why: 'other' }));
  ipcMain.handle('model:pause', () => model.pause());
  // The model has to stop running before its files can go.
  ipcMain.handle('model:remove', () => { engine.close(); return model.remove(); });
}

function handleListening() {
  const mac = process.platform === 'darwin';
  const bin = app.isPackaged ? path.join(process.resourcesPath, 'listen') : process.env.NOODLE_LISTEN;
  listening = createListening({
    bin: bin && fs.existsSync(bin) ? bin : null,
    spawn,
    access: {
      status: () => (mac ? systemPreferences.getMediaAccessStatus('microphone') : 'granted'),
      ask: () => systemPreferences.askForMediaAccess('microphone'),
    },
    send: (page, event) => { if (!page.isDestroyed()) page.send('listen:event', event); },
  });
  ipcMain.handle('listen:start', (e) => listening.start(e.sender));
  ipcMain.on('listen:sound', (e, samples) => listening.sound(e.sender, samples));
  ipcMain.on('listen:stop', (e) => listening.stop(e.sender));
  // Once you have said no, the Mac doesn't ask again. Only System Settings can change it.
  ipcMain.on('listen:allow', () => {
    if (mac) shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone');
  });
}

// Handwriting only goes to the app's own page. The iPhone's camera is opened by macOS, so Noodle asks for no permission.
function handleScanning() {
  const bin = app.isPackaged ? path.join(process.resourcesPath, 'scan') : process.env.NOODLE_SCAN;
  scanning = createScanning({
    bin: bin && fs.existsSync(bin) ? bin : null,
    spawn,
    send: (page, event) => {
      if (!page.isDestroyed()) page.send('scan:event', event);
    },
  });
  const mine = (e) => lectures.from(e.sender) === 'page';
  ipcMain.handle('scan:phone', (e) => (mine(e) ? scanning.phone(e.sender) : { ok: false, why: 'other' }));
  ipcMain.handle('scan:photo', (e, bytes) => (mine(e) ? scanning.photo(bytes) : { ok: false, why: 'other' }));
  ipcMain.on('scan:stop', (e) => scanning.stop(e.sender));
}

// noodle://app/assets/... is the course material, everything else under noodle://app/ is the app itself.
function serve(request) {
  const pathname = decodeURIComponent(new URL(request.url).pathname);
  const material = pathname.startsWith('/assets/');
  const file = inside(material ? assets.dir() : ROOT, material ? pathname.slice('/assets'.length) : pathname);
  if (!file) return new Response('Not found', { status: 404 });
  return net.fetch(pathToFileURL(file).toString(), { headers: request.headers }).catch(
    () => new Response('Not found', { status: 404 }),
  );
}

function openWindow() {
  const { width = 1320, height = 880 } = store.get('window') || {};
  win = new BrowserWindow({
    width,
    height,
    minWidth: 820,
    minHeight: 560,
    show: false,
    backgroundColor: '#131514',
    titleBarStyle: 'hiddenInset',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true },
  });
  win.once('ready-to-show', () => win.show());
  win.on('close', () => {
    const [w, h] = win.getSize();
    store.set('window', { width: w, height: h });
    store.flush();
  });
  win.on('closed', () => { win = null; });
  // Links never replace the app. Web links open in the browser.
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.loadURL('noodle://app/app/index.html');
}

function createLecturePlayer() {
  return createLectures({
    WebContentsView,
    session,
    openExternal: (url) => shell.openExternal(url),
    getWindow: () => win,
    store,
    preload: path.join(__dirname, 'preload.cjs'),
  });
}

// Each message is only taken from the page that has a reason to send it: the app itself, the card, or either.
function handleLectures() {
  const handle = (name, senders, run) => ipcMain.handle(`lecture:${name}`, (e, value) => (
    senders.includes(lectures.from(e.sender)) ? run(value) : { ok: false, why: 'sender' }
  ));
  handle('open', ['page'], (lecture) => lectures.open(lecture));
  handle('bounds', ['page'], (bounds) => lectures.setBounds(bounds));
  handle('close', ['page', 'card'], () => lectures.close());
  handle('reload', ['page', 'card'], () => lectures.reload());
  handle('card', ['page', 'card'], (card) => lectures.setCard(card));
  handle('drag', ['card'], (move) => lectures.dragCard(move));
  handle('now', ['card'], () => lectures.now());
  handle('about', ['card'], () => lectures.about());
  handle('keep', ['card'], (chat) => lectures.keepChat(chat));
  handle('settings', ['card'], () => { win.webContents.focus(); win.webContents.send('command', 'assistant'); });
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  });

  app.whenReady().then(() => {
    store = createStore(path.join(app.getPath('userData'), 'progress.json'));
    assets = createAssets({ root: ROOT, userData: app.getPath('userData') });
    createAssistant();
    protocol.handle('noodle', serve);
    ipcMain.handle('store:all', () => store.all());
    // The app's page has its own copy of what is saved, so nothing else may change it.
    ipcMain.handle('store:set', (e, key, value) => { if (lectures.from(e.sender) !== 'card') store.set(key, value); });
    ipcMain.handle('assets:status', () => assets.status());
    ipcMain.handle('assets:install', () => assets.install());
    handleAssistant();
    handleListening();
    handleScanning();
    lectures = createLecturePlayer();
    handleLectures();
    Menu.setApplicationMenu(buildMenu((name) => win && win.webContents.send('command', name)));
    openWindow();
    app.on('activate', () => { if (!win) openWindow(); });
  });

  app.on('before-quit', () => { store?.flush(); engine?.close(); listening?.close(); scanning?.close(); });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
}
