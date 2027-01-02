const { app, BrowserWindow, Menu, dialog, protocol, net, ipcMain, powerSaveBlocker, safeStorage, shell, systemPreferences } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { execFile, spawn } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const { createStore } = require('./main/store.cjs');
const { createAssets } = require('./main/assets.cjs');
const { createLibrary } = require('./main/library.cjs');
const { createOffice, printer } = require('./main/office.cjs');
const { createChatGPT } = require('./main/chatgpt.cjs');
const { createClaude, makeAddon } = require('./main/claude.cjs');
const { createOnline } = require('./main/online.cjs');
const { createModel } = require('./main/model.cjs');
const { createEngine } = require('./main/engine.cjs');
const { createBackground } = require('./main/background.cjs');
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
let library = null;
let chatgpt = null;
let claude = null;
let online = null;
let model = null;
let engine = null;
// Runs the matching model, which only setting up a module needs.
let matcher = null;
let lectures = null;
let listening = null;
let scanning = null;
// The free model's slow work, which the student's own questions go ahead of.
let background = null;
// Whether a module is being set up or checked, and whether Noodle is on its way out.
let working = false;
let leaving = false;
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
  background = createBackground(engine);
  matcher = createEngine({ bin, model, spawn, part: 'match' });
}

function handleAssistant() {
  ipcMain.handle('ai:status', async () => ({ keys: online.status(), mac: canRun ? await model.status() : null }));
  ipcMain.handle('ai:key', (_e, who, key) => (COMPANIES.includes(who) ? online.setKey(who, key) : { ok: false, why: 'other' }));
  const asking = createAsking({ engine: background.first, online, canRun: () => canRun, from: (sender) => lectures.from(sender) });
  ipcMain.handle('ai:ask', (e, id, who, body) => asking.ask(e.sender, id, who, body));
  ipcMain.on('ai:wake', () => { if (canRun) engine.wake(); });
  ipcMain.on('ai:stop', (e, id) => asking.stop(e.sender, id));
  ipcMain.handle('model:get', (_e, part) => (canRun && ['model', 'pages', 'match'].includes(part) ? model.get(part) : { ok: false, why: 'other' }));
  ipcMain.handle('model:pause', () => model.pause());
  // The model has to stop running before its files can go.
  ipcMain.handle('model:remove', () => { engine.close(); matcher.close(); return model.remove(); });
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
  ipcMain.handle('listen:start', (e, hints) => listening.start(e.sender, hints));
  ipcMain.on('listen:sound', (e, samples) => listening.sound(e.sender, samples));
  ipcMain.on('listen:stop', (e) => listening.stop(e.sender));
  // Once you have said no, the Mac doesn't ask again. Only System Settings can change it.
  ipcMain.on('listen:allow', () => {
    if (mac) shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone');
  });
}

// Scans only go to the app's own page. The iPhone's camera is opened by macOS, so Noodle asks for no permission.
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
  ipcMain.handle('scan:read', (e, bytes) => (mine(e) ? scanning.read(bytes) : { ok: false, why: 'other' }));
  ipcMain.on('scan:stop', (e) => scanning.stop(e.sender));
}

// Zips are opened by macOS itself. It never writes outside the folder it is given.
const unzip = (file, to) => new Promise((resolve, reject) => {
  const [cmd, args] = process.platform === 'darwin' ? ['/usr/bin/ditto', ['-x', '-k', file, to]] : ['unzip', ['-q', file, '-d', to]];
  execFile(cmd, args, { timeout: 5 * 60 * 1000 }, (e) => (e ? reject(e) : resolve()));
});

// Only the app's own page may touch modules or use a sign-in.
const fromPage = (run) => async (e, ...args) => {
  if (lectures.from(e.sender) !== 'page') return { ok: false, why: 'sender' };
  try { return await run(...args); } catch (error) { return { ok: false, error: error.message }; }
};

function handleModules() {
  library = createLibrary({ dir: () => assets.dir(), unzip, toPdf: createOffice({ unzip, print: printer(BrowserWindow) }), trash: (at) => shell.trashItem(at), downloads: () => (app.isPackaged ? '' : process.env.NOODLE_DOWNLOADS) || app.getPath('downloads') });
  const handle = (name, run) => ipcMain.handle(`module:${name}`, fromPage(run));
  handle('list', () => ({ ...library.list(), ...assets.status() }));
  handle('add', (what) => library.add(what));
  handle('read', (code) => library.read(code));
  handle('text', (code, file) => library.text(code, file));
  handle('write', (code, what) => { library.write(code, what); return { ok: true }; });
  handle('bring', (code, paths) => library.bring(code, paths, (step) => win?.webContents.send('module:step', step)));
  handle('scanned', (code, name, pictures) => library.scanned(code, name, pictures));
  handle('reading', (code, file) => library.reading(code, file));
  handle('keepReading', (code, file, pages, markdown) => { library.keepReading(code, file, pages, markdown); return { ok: true }; });
  handle('arrived', (since) => ({ ok: true, files: library.arrived(Number(since) || Date.now()) }));
  handle('remove', (code) => library.remove(code));
  handle('update', () => assets.update());
  handle('show', (file) => { const at = library.where(file); if (at) shell.showItemInFolder(at); });
  handle('choose', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(win, { message: 'Choose the folder, zips or files you downloaded', buttonLabel: 'Add', properties: ['openFile', 'openDirectory', 'multiSelections'], filters: [{ name: 'PDFs, slides, Word files and zips', extensions: ['pdf', 'zip', 'pptx', 'ppsx', 'pptm', 'ppsm', 'docx', 'docm'] }] });
    return canceled ? [] : filePaths;
  });
}

// Setting up a module with the free model. The page asks for one small thing at a time.
function handleMac() {
  let blocker = null;
  const run = (work) => fromPage((...args) => (canRun ? work(...args) : { ok: false, why: 'engine' }));
  ipcMain.handle('mac:ask', run((body) => background.ask(body)));
  ipcMain.handle('mac:embed', run((texts) => matcher.embed('setup', texts)));
  ipcMain.handle('mac:stop', fromPage(() => { background.stop(); matcher.stop('setup'); }));
  // Setting up can take hours, so the Mac stays awake for it. The screen may still go off. The checks after it can wait
  // for the Mac to wake up. `what` is 'setup', 'checks' or null, and either one goes on while the window is closed.
  ipcMain.handle('mac:awake', fromPage((what) => {
    if (blocker !== null) powerSaveBlocker.stop(blocker);
    blocker = what === 'setup' ? powerSaveBlocker.start('prevent-app-suspension') : null;
    working = !!what;
  }));
}

// ChatGPT answers Noodle, on the student's plan. Claude asks Noodle, from the Claude app.
function handleConnections() {
  const userData = app.getPath('userData');
  const env = app.isPackaged ? {} : process.env;
  chatgpt = createChatGPT({ dir: userData, safeStorage, fetch: (url, options) => net.fetch(url, options), openExternal: (url) => shell.openExternal(url), ...(env.NOODLE_CHATGPT && { issuer: env.NOODLE_CHATGPT, api: `${env.NOODLE_CHATGPT}/v1` }) });
  ipcMain.handle('chatgpt:status', fromPage(() => chatgpt.status()));
  ipcMain.handle('chatgpt:in', fromPage(async () => { const got = await chatgpt.signIn(); if (win) win.focus(); return got; }));
  ipcMain.handle('chatgpt:cancel', fromPage(() => chatgpt.cancel()));
  ipcMain.handle('chatgpt:out', fromPage(() => chatgpt.signOut()));
  ipcMain.handle('chatgpt:models', fromPage(() => chatgpt.models()));
  ipcMain.handle('chatgpt:ask', fromPage((body) => chatgpt.ask(body, (n) => win?.webContents.send('chatgpt:length', n))));
  ipcMain.handle('chatgpt:stop', fromPage(() => chatgpt.stop()));

  // What Claude asks is answered by the page, which has the PDFs open.
  const waiting = new Map();
  let next = 0;
  let ready = false;
  ipcMain.on('claude:answer', (e, id, result) => { if (lectures.from(e.sender) === 'page') { waiting.get(id)?.(result); waiting.delete(id); } });
  ipcMain.on('claude:ready', (e) => { if (lectures.from(e.sender) === 'page') ready = true; });
  const answer = async (name, args) => {
    if (!win) { ready = false; openWindow(); }
    for (let i = 0; i < 100 && !ready; i += 1) await new Promise((r) => { setTimeout(r, 100); });
    if (!win || !ready) throw new Error('Noodle is still opening. Try again in a moment.');
    const id = ++next;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { waiting.delete(id); reject(new Error('Noodle took too long. Try again.')); }, 200000);
      waiting.set(id, (result) => { clearTimeout(timer); resolve(result); });
      win.webContents.send('claude:ask', id, name, args);
    });
  };
  const socket = path.join(userData, 'claude.sock');
  claude = createClaude({ socket, answer });
  if (store.get('claude')) claude.start();
  const has = () => process.platform === 'darwin' && !!app.getApplicationNameForProtocol('claude://');
  ipcMain.handle('claude:status', fromPage(() => ({ on: claude.on(), app: has() })));
  ipcMain.handle('claude:turn', fromPage((on) => { store.set('claude', !!on); if (on) claude.start(); else claude.stop(); return { ok: true }; }));
  // Opening the file is what makes Claude offer to install it.
  ipcMain.handle('claude:install', fromPage(async () => {
    const file = path.join(userData, 'Noodle.mcpb');
    const addon = path.join(__dirname, 'addon');
    const bundle = app.isPackaged ? path.join(process.resourcesPath, '..', '..') : app.getPath('exe');
    fs.writeFileSync(file, makeAddon({ addon, socket, app: bundle, version: app.getVersion(), icon: path.join(addon, 'icon.png') }));
    store.set('claude', true);
    claude.start();
    const why = await shell.openPath(file);
    return why ? { ok: false, file } : { ok: true };
  }));
  ipcMain.handle('claude:open', fromPage((text) => shell.openExternal(`claude://claude.ai/new?q=${encodeURIComponent(String(text).slice(0, 6000))}`)));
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

// Said once. Saving carries on being tried until it works.
function notSaved(e) {
  const detail = e.code === 'ENOSPC' ? 'Your Mac has no space left. Make some room, and Noodle saves everything by itself.' : `Noodle couldn’t write to its own folder (${e.code || e.message}). It keeps trying.`;
  const message = { type: 'warning', message: 'Your progress isn’t being saved', detail: `${detail} Until then, what you do is only kept while Noodle is open.` };
  if (leaving) return;
  if (win) dialog.showMessageBox(win, message); else dialog.showMessageBox(message);
}

function openWindow() {
  const { width = 1320, height = 880 } = store.get('window') || {};
  win = new BrowserWindow({
    width,
    height,
    minWidth: 820,
    minHeight: 560,
    show: false,
    // The theme's own colour, so opening doesn't flash another one.
    backgroundColor: /^#[0-9a-f]{6}$/.test(store.get('shade')) ? store.get('shade') : '#141310',
    titleBarStyle: 'hiddenInset',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true },
  });
  win.once('ready-to-show', () => win.show());
  win.on('close', (e) => {
    const [w, h] = win.getSize();
    store.set('window', { width: w, height: h });
    store.flush();
    // Work on a module happens in the page, so the page stays until it is done.
    if (working && !leaving && process.platform === 'darwin') { e.preventDefault(); win.hide(); }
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
  handle('hide', ['page'], () => lectures.hide());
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
    if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
  });

  app.whenReady().then(() => {
    store = createStore(path.join(app.getPath('userData'), 'progress.json'), undefined, { failed: notSaved });
    assets = createAssets({ root: ROOT, userData: app.getPath('userData') });
    createAssistant();
    protocol.handle('noodle', serve);
    ipcMain.handle('store:all', () => store.all());
    // The app's page has its own copy of what is saved, so nothing else may change it.
    ipcMain.handle('store:set', (e, key, value) => { if (lectures.from(e.sender) !== 'card') store.set(key, value); });
    handleAssistant();
    handleListening();
    handleScanning();
    lectures = createLecturePlayer();
    handleLectures();
    handleModules();
    handleMac();
    handleConnections();
    Menu.setApplicationMenu(buildMenu((name) => win && win.webContents.send('command', name)));
    openWindow();
    if (store.damaged) {
      dialog.showMessageBox(win, { type: 'warning', message: 'Your progress file was damaged', detail: `${store.damaged.rescued ? 'Noodle is using its last good copy, from just before.' : 'There was no good copy of it, so your ticks start again.'} The damaged file is kept as ${path.basename(store.damaged.file)}, beside progress.json in Noodle’s folder.` });
    }
    app.on('activate', () => { if (!win) openWindow(); else win.show(); });
  });

  app.on('before-quit', () => { leaving = true; store?.flush(); engine?.close(); matcher?.close(); listening?.close(); scanning?.close(); claude?.stop(); });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
}
