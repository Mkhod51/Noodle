import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { createRequire } from 'node:module';
import { byLine, createScanner, photosIn, place, tidy } from '../app/js/scan.js';
import { readRequest } from '../app/js/tutor.js';

const { createScanning } = createRequire(import.meta.url)('../app/main/scanning.cjs');
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

function rig(options = {}) {
  const sent = [];
  const helpers = [];
  const scanning = createScanning({
    bin: 'scan',
    spawn(_bin, [mode]) {
      const child = Object.assign(new EventEmitter(), { mode, stdin: new PassThrough(), stdout: new PassThrough(), killed: false });
      child.kill = () => { child.killed = true; };
      helpers.push(child);
      return child;
    },
    send: (page, event) => sent.push([page, event]),
    tidyTime: 1,
    ...options,
  });
  return { scanning, sent, helpers };
}

test('pages arrive as they are scanned, even in halves, and it ends once', async () => {
  const { scanning, sent, helpers } = rig();
  assert.deepEqual(await scanning.phone('page'), { ok: true });
  helpers[0].stdout.write('{"phone":"A phone"}\n{"pa');
  helpers[0].stdout.write('ge":"abc"}\nnot json\n{"page":"def"}\n');
  await settle();
  helpers[0].emit('close', 0);
  await settle();
  assert.deepEqual(sent.map(([, e]) => e), [{ phone: 'A phone' }, { picture: 'abc' }, { picture: 'def' }, { end: true, why: null }]);
});

test('says why a scan came to nothing, and a stopped one ends its helper', async () => {
  const none = rig();
  await none.scanning.phone('page');
  none.helpers[0].stdout.write('{"error":"nophone"}\n');
  await settle();
  none.helpers[0].emit('close', 1);
  await settle();
  assert.deepEqual(none.sent, [['page', { end: true, why: 'nophone' }]]);

  const stopped = rig();
  await stopped.scanning.phone('page');
  stopped.scanning.stop('another page');
  assert.equal(stopped.helpers[0].killed, false);
  stopped.scanning.stop('page');
  await settle();
  assert.equal(stopped.helpers[0].stdin.writableEnded, true);
  assert.equal(stopped.helpers[0].killed, true);
  // The page stopped it, so it needs no telling, and might take it for the end of its next scan.
  assert.deepEqual(stopped.sent, []);
  assert.deepEqual(await rig({ bin: null }).scanning.phone('page'), { ok: false, why: 'noscan' });
});

test('a photo goes to the helper whole and comes back straightened', async () => {
  const { scanning, helpers } = rig();
  const answer = scanning.photo(Uint8Array.of(1, 2, 3));
  assert.equal(helpers[0].mode, 'photo');
  assert.deepEqual([...helpers[0].stdin.read()], [1, 2, 3]);
  helpers[0].stdout.write('{"page":"abc"}\n');
  await settle();
  helpers[0].emit('close', 0);
  assert.deepEqual(await answer, { ok: true, picture: 'abc' });
  assert.deepEqual(await scanning.photo('words'), { ok: false, why: 'unreadable' });
  assert.deepEqual(await rig({ photoTime: 5 }).scanning.photo(Uint8Array.of(1)), { ok: false, why: 'other' });
});

// A scanner whose main process and reader are played by the test.
function pageRig(readings) {
  let hear;
  const seen = { states: [], pictures: [], text: '', ends: [] };
  const noodle = { onScan: (fn) => { hear = fn; }, scanPhone: async () => ({ ok: true }), scanPhoto: async (b) => (b.length ? { ok: true, picture: `p${b[0]}` } : { ok: false, why: 'unreadable' }), scanStop: () => { seen.stopped = true; } };
  const read = (picture, onText) => { const { text, ...result } = readings[picture]; onText(text); return { done: Promise.resolve(result), stop() {} }; };
  const scan = createScanner(noodle, read)({
    onState: (s) => seen.states.push(s), onPicture: (p) => seen.pictures.push(p), onText: (t) => { seen.text = t; }, onEnd: (why) => seen.ends.push(why),
  });
  return { scan, seen, hear: (e) => hear(e) };
}

test('pages are read in order, and it ends when the last one is', async () => {
  const { scan, seen, hear } = pageRig({ a: { ok: true, text: '$x=1$' }, b: { ok: true, text: '$y=2$' } });
  await scan.phone();
  hear({ phone: 'A phone' });
  hear({ picture: 'a' });
  hear({ picture: 'b' });
  hear({ end: true, why: null });
  await settle();
  assert.deepEqual(seen, { states: ['phone', 'scanning', 'reading', 'reading'], pictures: ['a', 'b'], text: '$x=1$\n\n$y=2$', ends: [null] });
});

test('closing the scanner is not a problem, but a blank page or a failed reading is', async () => {
  const closed = pageRig({});
  await closed.scan.phone();
  closed.hear({ end: true, why: 'cancelled' });
  assert.deepEqual(closed.seen.ends, [null]);

  const file = (...bytes) => ({ arrayBuffer: async () => Uint8Array.from(bytes).buffer });
  for (const [reading, files, why] of [[{ ok: true, text: ' ' }, [file(1)], 'blank'], [{ ok: false, why: 'offline', text: '' }, [file(1)], 'offline'], [{ ok: true, text: 'x' }, [file()], 'unreadable']]) {
    const { scan, seen } = pageRig({ p1: reading });
    await scan.photos(files);
    await settle();
    assert.deepEqual(seen.ends, [why]);
  }
});

test('cancelling stops the helper and ends at once', async () => {
  const { scan, seen, hear } = pageRig({ a: { ok: true, text: 'x' } });
  await scan.phone();
  scan.cancel();
  hear({ picture: 'a' });
  await settle();
  assert.deepEqual([seen.stopped, seen.ends, seen.text], [true, [null], '']);
});

test('what was read is tidied, and goes in on a line of its own', () => {
  assert.equal(tidy('```latex\n\\(x\\) is\n$$\ny = 2\n$$\n```'), '$x$ is\n$y = 2$');
  assert.equal(byLine('a\n b\n\nc'), 'a\n\nb\n\nc');
  assert.deepEqual(place('so', 'x', 'then'), { text: 'so\nx\nthen', end: 4 });
  assert.deepEqual(place('', 'x', ''), { text: 'x', end: 1 });
});

test('photos are told from other files, HEIC ones too', () => {
  const files = [{ name: 'a.HEIC', type: '' }, { name: 'b.pdf', type: 'application/pdf' }, { name: 'c', type: 'image/png' }];
  assert.deepEqual(photosIn({ files }).map((f) => f.name), ['a.HEIC', 'c']);
  assert.deepEqual(photosIn(null), []);
  assert.equal(photosIn({ files, getData: () => 'a.HEIC' }).length, 2);
  assert.equal(photosIn({ files, getData: () => 'words to use' }).length, 0);
});

test('the reader is told to copy and not to mark', () => {
  const { messages: [{ parts }] } = readRequest('abc');
  assert.equal(parts[0].image, 'abc');
  assert.match(parts[1].text, /Keep every mistake/);
});

test('reads a printed page with the helper, and says when it can’t', async () => {
  const { scanning, helpers } = rig();
  const waiting = scanning.read(new Uint8Array([1, 2]));
  helpers[0].stdout.write('{"lines":[{"text":"1. Why?","at":[0.1,0.1,0.5,0.2],"tall":0.02}]}\n');
  await settle();
  helpers[0].emit('close', 0);
  assert.deepEqual([helpers[0].mode, await waiting], ['read', { ok: true, lines: [{ text: '1. Why?', at: [0.1, 0.1, 0.5, 0.2], tall: 0.02 }] }]);
  assert.deepEqual(await rig({ bin: null }).scanning.read(new Uint8Array([1])), { ok: false, why: 'noscan' });
});
