import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { canVisit, canOpen, isSignIn, lessonId, mediaIdIn } = require('../app/main/lecture-links.cjs');
const { transcriptUrls, findMediaIds, parseTranscript, parseVtt } = require('../app/main/lecture-transcript.cjs');
const { readCard, place, drag, remember, toWindow, isDrag, START } = require('../app/main/lecture-card.cjs');
const { pickVideo } = require('../app/main/lecture-page.cjs');
const { createLectures } = require('../app/main/lectures.cjs');

const ID = '0a1b2c3d-1111-4222-8333-aabbccddeeff';
const OTHER = '1a1b2c3d-1111-4222-8333-aabbccddeeff';
const LESSON = 'https://echo360.org.uk/lesson/G_1:two:three/classroom';
const HOME = 'https://echo360.org.uk/home';
const LOGIN = 'https://login.microsoftonline.com/common/login';

test('only the listed sites can be visited, and only over https', () => {
  for (const url of [LESSON, 'https://login.echo360.org.uk/', 'https://websignon.warwick.ac.uk/a', LOGIN]) assert.ok(canVisit(url), url);
  for (const url of [
    'http://echo360.org.uk/', 'https://notecho360.org.uk/', 'https://echo360.org.uk.evil.example/', 'https://evil.example/?echo360.org.uk',
    'https://echo360.org.uk@evil.example/', 'https://echo360.org.uk:8443/', 'https://a.login.live.com/', 'javascript:alert(1)', 'about:blank', '', undefined,
  ]) assert.ok(!canVisit(url), url);
});

test('a lecture must be a lesson on Echo360', () => {
  assert.ok(canOpen(LESSON));
  for (const url of [HOME, 'https://echo360.org.uk/lesson/', 'http://echo360.org.uk/lesson/a', 'https://login.echo360.org.uk/lesson/a', 'https://me@echo360.org.uk/lesson/a', 'https://echo360.org.uk/lesson/%']) assert.ok(!canOpen(url), url);
  assert.equal(lessonId(LESSON), 'G_1:two:three');
  assert.equal(lessonId('https://echo360.org.uk/lesson/G_1%3Atwo%3Athree/classroom#x'), 'G_1:two:three');
});

test('sign-in pages are told apart from the lecture', () => {
  for (const url of [LOGIN, 'https://websignon.warwick.ac.uk/', 'https://login.echo360.org.uk/', 'https://echo360.org.uk/login?x', 'https://echo360.org.uk/directLogin']) assert.ok(isSignIn(url), url);
  for (const url of [LESSON, HOME, 'https://evil.example/login', 'https://echo360.org.uk/authors']) assert.ok(!isSignIn(url), url);
});

test('a recording is found in the page\'s requests, for the open lesson only', () => {
  const base = 'https://echo360.org.uk/api/ui/echoplayer/lessons';
  assert.equal(mediaIdIn(`${base}/G_1%3Atwo/medias/${ID}/x`, 'G_1:two'), ID);
  assert.equal(mediaIdIn(`${base}/G_9/medias/${ID}/x`, 'G_1:two'), null);
  assert.equal(mediaIdIn(`https://content.echo360.org.uk/medias/${ID.toUpperCase()}/s1.m4s`, 'G_1:two'), ID);
  assert.equal(mediaIdIn('https://echo360.org.uk/medias/all/', 'G_1:two'), null);
  assert.equal(mediaIdIn(`https://evil.example/medias/${ID}/`, 'G_1:two'), null);
});

test('a recording is found in the page\'s player data, however it is written', () => {
  const data = { lesson: { id: 'G_1' }, medias: [{ title: 'a', id: OTHER }], video: { mediaId: ID } };
  assert.deepEqual(findMediaIds(data), [ID, OTHER]);
  assert.deepEqual(findMediaIds(`Echo["echoPlayerV2FullApp"](${JSON.stringify(JSON.stringify(data))});`), [ID, OTHER]);
  assert.deepEqual(findMediaIds(`{"poster":"https:\\/\\/echo360.org.uk\\/medias\\/${ID}\\/p.jpg"}`), [ID]);
  const loop = {};
  loop.loop = loop;
  for (const nothing of [null, undefined, 4, '', 'mediaId', { mediaId: '../../x' }, loop]) assert.deepEqual(findMediaIds(nothing), []);
  assert.equal(transcriptUrls('G_1:two', ID).json, `https://echo360.org.uk/api/ui/echoplayer/lessons/G_1%3Atwo/medias/${ID}/transcript`);
});

test('a transcript is read into seconds, and anything odd is left out', () => {
  const cues = [
    { startMs: 2000, endMs: 3500, speaker: 'A', content: ' Second\nline ' },
    { startMs: '0', endMs: 1500, content: 'First &amp; <b>best</b>' },
    { startMs: null, endMs: 1, content: 'no start' }, { startMs: 5, endMs: 1, content: 'backwards' }, { startMs: 1, endMs: 2, content: 7 }, null,
  ];
  const read = [{ start: 0, end: 1.5, text: 'First & best' }, { start: 2, end: 3.5, text: 'Second line' }];
  assert.deepEqual(parseTranscript({ data: { contentJSON: { cues } } }), read);
  assert.deepEqual(parseTranscript(JSON.stringify({ data: { contentJSON: JSON.stringify({ cues }) } })), read);
  for (const nothing of [null, '', '<html>', {}, { data: null }, { data: { contentJSON: { cues: {} } } }, { data: { contentJSON: { cues: [] } } }]) assert.equal(parseTranscript(nothing), null);
});

test('a transcript file is read too', () => {
  const text = 'WEBVTT\r\n\r\nNOTE made up\r\n\r\n1\r\n00:01.500 --> 00:02.000 align:start\r\n<v Someone>Two\r\nlines\r\n\r\n01:00:00.000 --> 01:00:01.000\r\nif a < b then\r\n';
  assert.deepEqual(parseVtt(text), [{ start: 1.5, end: 2, text: 'Two lines' }, { start: 3600, end: 3601, text: 'if a < b then' }]);
  for (const nothing of [null, '', '<html>', 'WEBVTT\n\n']) assert.equal(parseVtt(nothing), null);
});

test('the longest video is the lecture, and the page\'s answer is not trusted', () => {
  assert.deepEqual(pickVideo([{ time: 1, duration: 20, playing: false }, { time: 12, duration: 40, playing: true }, { time: 3, duration: NaN }]), { time: 12, duration: 40, playing: true });
  assert.deepEqual(pickVideo([{ time: 900, duration: 40, playing: 'yes', extra: 1 }]), { time: 40, duration: 40, playing: false });
  assert.deepEqual(pickVideo([{ time: 'x', duration: 1e12 }]), { time: 0, duration: 86400, playing: false });
  for (const nothing of [null, 'x', {}, [], [null], [{ time: 1, duration: Infinity }]]) assert.deepEqual(pickVideo(nothing), { time: null, duration: null, playing: false });
});

const AREA = { x: 0, y: 48, width: 1200, height: 800 };

test('the card and the pill start in the bottom right, clear of the controls', () => {
  assert.deepEqual(place(START, AREA, true), { x: 782, y: 176, width: 400, height: 540 });
  assert.deepEqual(place(START, AREA, false), { x: 1090, y: 674, width: 92, height: 42 });
  for (const damaged of [undefined, null, {}, { x: 1, y: 1, width: 0, height: 5 }, { x: 'a', y: 1, width: 1, height: 1 }]) assert.equal(readCard(damaged), START);
});

test('the card stays inside the video however it is dragged', () => {
  const start = { x: 100, y: 100, width: 400, height: 540 };
  const move = (dx, dy) => drag(start, { kind: 'move', dx, dy }, AREA);
  const pull = (edge, dx, dy) => drag(start, { kind: 'resize', edge, dx, dy }, AREA);
  assert.deepEqual(move(50, -20), { ...start, x: 150, y: 80 });
  assert.deepEqual(move(-999, 999), { ...start, x: 0, y: 260 });
  assert.deepEqual(pull('se', 60, 40), { ...start, width: 460, height: 580 });
  assert.deepEqual(pull('se', 9999, 9999), { ...start, width: 1100, height: 700 });
  assert.deepEqual(pull('nw', -999, -999), { x: 0, y: 0, width: 500, height: 640 });
  assert.deepEqual(pull('nw', 999, 999), { x: 200, y: 380, width: 300, height: 260 });
  assert.deepEqual(pull('e', -999, 70), { ...start, width: 300 });
  assert.deepEqual(pull('s', 70, 10), { ...start, height: 550 });
});

test('the card keeps to its corner, and gets its size back after a small window', () => {
  const start = { x: 700, y: 150, width: 400, height: 540 };
  const card = remember(START, { ...start, x: 0 }, start, AREA);
  assert.deepEqual(card, { x: 100, y: 110, width: 400, height: 540, right: true, bottom: true });
  assert.deepEqual(place(card, { width: 1000, height: 700 }, true), { x: 500, y: 50, width: 400, height: 540 });
  assert.deepEqual(place(card, { width: 450, height: 300 }, true), { x: 0, y: 0, width: 400, height: 300 });
  assert.deepEqual(place(card, AREA, true), start);
  // Moving it while it is squeezed doesn't make the squeeze permanent.
  const small = { width: 900, height: 400 };
  const squeezed = place(card, small, true);
  const moved = remember(card, squeezed, drag(squeezed, { kind: 'move', dx: -400, dy: 0 }, small), small);
  assert.deepEqual([moved.width, moved.height, moved.right, moved.x], [400, 540, false, 0]);
});

test('the pill is on the card\'s nearest corner, and moving it moves the card', () => {
  const card = { x: 30, y: 20, width: 400, height: 540, right: false, bottom: false };
  assert.deepEqual(place(card, AREA, false), { x: 30, y: 20, width: 92, height: 42 });
  const pill = place(card, AREA, false);
  const moved = remember(card, pill, drag(pill, { kind: 'move', dx: 5000, dy: 0 }, AREA), AREA);
  assert.deepEqual(place(moved, AREA, true), { x: 800, y: 20, width: 400, height: 540 });
});

test('page measurements become window ones, and bad messages are refused', () => {
  assert.deepEqual(toWindow({ x: 0, y: 48, width: 1000, height: 600 }, 1.25), { x: 0, y: 60, width: 1250, height: 750 });
  for (const bad of [null, {}, { x: 0, y: 0, width: 0, height: 5 }, { x: NaN, y: 0, width: 1, height: 1 }]) assert.equal(toWindow(bad, 1), null);
  assert.ok(isDrag({ kind: 'move', dx: 1, dy: 1 }) && isDrag({ kind: 'resize', edge: 'nw', dx: 1, dy: 1 }));
  for (const bad of [null, { kind: 'move', dx: '1', dy: 1 }, { kind: 'resize', dx: 1, dy: 1 }, { kind: 'resize', edge: 'we', dx: 1, dy: 1 }]) assert.ok(!isDrag(bad));
});

// Just enough of Electron to follow what the player loads and says.
class Contents extends EventEmitter {
  loads = [];
  gone = false;
  isDestroyed() { return this.gone; }
  isFocused() { return this.focused === true; }
  focus() { this.focused = true; }
  getURL() { return this.loads.at(-1) || ''; }
  getZoomFactor() { return 1; }
  setWindowOpenHandler(fn) { this.popup = fn; }
  loadURL(url) { this.loads.push(url); return Promise.resolve(); }
  send(channel, value) { this.emit('sent', channel, value); }
  close() { this.gone = true; }
  reload() { this.reloads = (this.reloads || 0) + 1; }
  scripts = [];
  mainFrame = { executeJavaScript: async (script) => { this.scripts.push(script); } };
}
class View {
  webContents = new Contents();
  setBounds(b) { this.bounds = b; }
  setBorderRadius() {}
  setBackgroundColor() {}
  setVisible(v) { this.visible = v; }
}

function setUp() {
  const saved = {};
  const views = [];
  const outside = [];
  const states = [];
  const ses = Object.assign(new EventEmitter(), {
    setPermissionRequestHandler() {}, setPermissionCheckHandler() {}, webRequest: { onSendHeaders() {} }, clearCache: async () => {}, clearStorageData: async () => {},
  });
  const win = Object.assign(new EventEmitter(), {
    webContents: new Contents(), isDestroyed: () => false,
    contentView: { addChildView: (v) => views.push(v), removeChildView: (v) => views.splice(views.indexOf(v), 1) },
  });
  win.webContents.on('sent', (channel, value) => { if (channel === 'lecture:state') states.push(value.status); });
  const lectures = createLectures({ WebContentsView: View, session: { fromPartition: () => ses }, openExternal: (url) => outside.push(url), getWindow: () => win, store: { get: (key) => saved[key], set() {} }, preload: 'p' });
  const open = () => lectures.open({ url: LESSON, title: 'Made up', bounds: AREA });
  const arrive = (url) => views[0].webContents.emit('did-navigate', {}, url, 200);
  return { lectures, views, saved, outside, states, win, open, arrive };
}

test('after signing in it goes to the lesson once, and never loops', () => {
  const { views, states, open, arrive } = setUp();
  open();
  const video = views[0].webContents;
  arrive(LOGIN);
  arrive(HOME);
  assert.deepEqual(video.loads, [LESSON, LESSON]);
  arrive(LOGIN);
  arrive(HOME);
  assert.equal(video.loads.length, 2);
  arrive(LESSON);
  assert.deepEqual(states, ['loading', 'signin', 'loading', 'signin', 'signin', 'ready']);
  arrive(HOME);
  assert.equal(video.loads.length, 2);
});

test('failures are named, and stopped loads and frames are ignored', () => {
  const { views, states, open } = setUp();
  open();
  const fail = (code, main = true) => views[0].webContents.emit('did-fail-load', {}, code, '', LESSON, main);
  fail(-3);
  fail(-106, false);
  assert.deepEqual(states, ['loading']);
  fail(-106);
  fail(-501);
  assert.deepEqual(states, ['loading', 'offline', 'failed']);
});

test('links leave for the browser unless they are part of signing in', () => {
  const { views, outside, open } = setUp();
  open();
  const { popup, loads } = views[0].webContents;
  assert.deepEqual(popup({ url: 'https://example.org/' }), { action: 'deny' });
  popup({ url: 'http://example.org/' });
  popup({ url: LOGIN });
  assert.deepEqual(outside, ['https://example.org/']);
  assert.deepEqual(loads, [LESSON, LOGIN]);
});

test('the card changes size once its page has had time to fade, and gives the keyboard back', async () => {
  const { lectures, views, open, arrive } = setUp();
  open();
  arrive(LESSON);
  const [video, card] = views;
  const told = [];
  card.webContents.on('sent', (_channel, value) => told.push(value.open));
  lectures.setCard({ open: true });
  assert.deepEqual([told, card.bounds.width, card.webContents.focused], [[true], 92, true]);
  await new Promise((r) => setTimeout(r, 180));
  assert.equal(card.bounds.width, 400);
  lectures.setCard({ open: false });
  lectures.setCard({ open: true });
  lectures.setCard({ open: false });
  assert.ok(video.webContents.focused);
  await new Promise((r) => setTimeout(r, 180));
  assert.equal(card.bounds.width, 92);
  lectures.setCard({ open: true });
  lectures.close();
  await new Promise((r) => setTimeout(r, 180));
});

test('what was said about a lecture is kept until Noodle quits, for that lecture only', () => {
  const { lectures, open } = setUp();
  assert.equal(lectures.about().ok, false);
  open();
  assert.equal(lectures.about().chat, null);
  lectures.keepChat({ turns: [], draft: 'hm' });
  lectures.close();
  assert.equal(lectures.keepChat({ turns: [], draft: 'late' }).ok, false);
  open();
  assert.equal(lectures.about().chat.draft, 'hm');
  lectures.open({ url: LESSON.replace('G_1', 'G_2'), bounds: AREA });
  assert.equal(lectures.about().chat, null);
});

test('only Noodle\'s own pages are answered, and closing leaves nothing behind', () => {
  const { lectures, views, win, open } = setUp();
  assert.equal(lectures.open({ url: HOME, bounds: AREA }).why, 'address');
  open();
  const [video, card] = views;
  assert.deepEqual([win, card, video].map((v) => lectures.from(v.webContents)), ['page', 'card', null]);
  open();
  assert.ok(video.webContents.gone && card.webContents.gone);
  assert.equal(views.length, 2);
  const [last] = views;
  win.webContents.emit('did-navigate');
  assert.equal(views.length, 0);
  assert.deepEqual([win.listenerCount('closed'), win.listenerCount('resize'), win.webContents.listenerCount('did-navigate')], [0, 0, 0]);
  last.webContents.emit('did-navigate', {}, LESSON, 200);
  assert.equal(views.length, 0);
});

test('a lecture waits behind Settings where it was, and only its own link brings it back', () => {
  const { lectures, views, saved, states, open, arrive } = setUp();
  assert.equal(lectures.hide().ok, false);
  open();
  arrive(LESSON);
  const [video, card] = views;
  lectures.setCard({ open: true });
  lectures.hide();
  assert.deepEqual([video.visible, card.visible, video.webContents.scripts.length], [false, false, 1]);
  // Something that arrives meanwhile doesn't put it on top of Settings.
  arrive(LESSON);
  assert.equal(video.visible, false);
  assert.deepEqual([open().ok, views.length, views[0] === video, video.visible, card.visible, states.at(-1)], [true, 2, true, true, true, 'ready']);
  assert.deepEqual([lectures.about().open, video.webContents.loads.length, card.webContents.reloads], [true, 1, undefined]);
  // The card shows a setting that was changed.
  lectures.hide();
  saved.settings = { theme: 'light' };
  open();
  assert.equal(card.webContents.reloads, 1);
  lectures.hide();
  lectures.open({ url: LESSON.replace('G_1', 'G_2'), bounds: AREA });
  assert.ok(video.webContents.gone && views[0] !== video);
});

test('a link to another lecture starts its own conversation, without the first one\'s title', () => {
  const { lectures, views, win, arrive } = setUp();
  const lessons = [];
  win.webContents.on('sent', (channel, value) => { if (channel === 'lecture:state') lessons.push(value.lesson); });
  lectures.open({ url: LESSON, title: 'Made up', bounds: AREA, about: { name: 'Lecture 1', module: 'XX1', title: 'Made up', topics: 'Lids' } });
  // Echo360 can send the link to a longer name for the same lecture.
  arrive(LESSON.replace('G_1', 'G_1_2026'));
  lectures.keepChat({ turns: [], draft: 'first' });
  assert.equal(lectures.about().about.title, 'Made up');
  arrive(LESSON.replace('G_1', 'G_2'));
  assert.deepEqual(lectures.about(), { ok: true, about: { module: 'XX1', name: 'Another lecture' }, open: false, chat: null });
  assert.equal(views[1].webContents.reloads, 1);
  assert.deepEqual([lessons[0], lessons.at(-1)], ['G_1:two:three', 'G_2:two:three']);
});
