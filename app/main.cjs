const { app, BrowserWindow, Menu, protocol, net, ipcMain, safeStorage, shell } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { createStore } = require('./main/store.cjs');
const { createAssets } = require('./main/assets.cjs');
const { createGemini } = require('./main/gemini.cjs');
const { startDictation } = require('./main/dictation.cjs');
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
let gemini = null;
let lectures = null;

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
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  });

  app.whenReady().then(() => {
    store = createStore(path.join(app.getPath('userData'), 'progress.json'));
    assets = createAssets({ root: ROOT, userData: app.getPath('userData') });
    gemini = createGemini({
      file: path.join(app.getPath('userData'), 'gemini-key'),
      safeStorage,
      fetch: (url, options) => net.fetch(url, options),
      // Tests can put something else in Google's place. The built app always talks to Google.
      base: app.isPackaged ? undefined : process.env.NOODLE_GEMINI,
    });
    protocol.handle('noodle', serve);
    ipcMain.handle('store:all', () => store.all());
    ipcMain.handle('store:set', (_e, key, value) => store.set(key, value));
    ipcMain.handle('assets:status', () => assets.status());
    ipcMain.handle('assets:install', () => assets.install());
    ipcMain.handle('ai:status', () => gemini.status());
    ipcMain.handle('ai:key', (_e, key) => gemini.setKey(key));
    ipcMain.handle('ai:ask', (e, id, body) => gemini.ask(id, body, (text) => { if (!e.sender.isDestroyed()) e.sender.send('ai:text', id, text); }));
    ipcMain.on('ai:stop', (_e, id) => gemini.stop(id));
    ipcMain.handle('dictate', () => startDictation({ menu: Menu, focused: () => !!win?.isFocused() }));
    lectures = createLecturePlayer();
    handleLectures();
    Menu.setApplicationMenu(buildMenu((name) => win && win.webContents.send('command', name)));
    openWindow();
    app.on('activate', () => { if (!win) openWindow(); });
  });

  app.on('before-quit', () => store && store.flush());
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
}
