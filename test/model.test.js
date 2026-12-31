import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const { createModel, FILES } = createRequire(import.meta.url)('../app/main/model.cjs');

const DATA = { model: crypto.randomBytes(400000), pages: crypto.randomBytes(200000) };
const temp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'noodle-')), 'model');
const range = (req) => Number(/bytes=(\d+)-/.exec(req.headers.range || '')?.[1] ?? 0);

// The whole file, or the rest of it when asked.
function serve(req, res, data) {
  const from = range(req);
  if (from >= data.length) return res.writeHead(416).end();
  if (req.headers.range) res.writeHead(206, { 'content-range': `bytes ${from}-${data.length - 1}/${data.length}`, 'content-length': data.length - from });
  else res.writeHead(200, { 'content-length': data.length });
  res.end(data.subarray(from));
}
// Sends some of what was asked for, then calls then().
function some(req, res, data, bytes, then = () => res.destroy()) {
  const from = range(req);
  res.writeHead(req.headers.range ? 206 : 200, req.headers.range ? { 'content-range': `bytes ${from}-${data.length - 1}/${data.length}` } : {});
  res.write(data.subarray(from, from + bytes), () => setTimeout(then, 20));
}

async function setup(t, handler = serve, more = {}) {
  const asked = [];
  const server = http.createServer((req, res) => {
    const part = req.url.slice(1);
    asked.push([part, req.headers.range || null]);
    handler(req, res, DATA[part], asked.length);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const files = Object.fromEntries(Object.entries(DATA).map(([part, data]) => [part, {
    name: `${part}.gguf`, size: data.length, sha256: crypto.createHash('sha256').update(data).digest('hex'), url: `http://127.0.0.1:${server.address().port}/${part}`,
  }]));
  const dir = more.dir || temp();
  const seen = [];
  const make = () => createModel({ dir, files, space: () => 2e9, onChange: (s) => seen.push(s), stall: 200, waits: [5, 5, 5], ...more });
  const file = (part) => path.join(dir, `${part}.gguf`);
  const keep = (part, bytes) => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(`${file(part)}.part`, bytes); };
  const good = (part) => fs.readFileSync(file(part)).equals(DATA[part]) && !fs.existsSync(`${file(part)}.part`);
  return { model: make(), make, dir, asked, seen, file, keep, good };
}
const until = async (check) => { for (let i = 0; i < 400; i++) { if (await check()) return; await new Promise((r) => setTimeout(r, 5)); } assert.fail('never happened'); };

test('the real files are pinned by size and checksum', () => {
  assert.deepEqual(Object.keys(FILES), ['model', 'pages', 'match']);
  for (const f of Object.values(FILES)) assert.ok(f.size > 1e8 && /^[0-9a-f]{64}$/.test(f.sha256) && f.url.endsWith(f.name));
});

test('a file is downloaded, checked and only then given its name', async (t) => {
  const { model, seen, good, file } = await setup(t);
  const before = await model.status();
  assert.deepEqual(before, { model: { size: 400000, got: 0, ready: false, busy: false, why: null }, pages: { size: 200000, got: 0, ready: false, busy: false, why: null }, free: 2e9 });
  assert.equal(model.path('model'), null);
  assert.deepEqual(await model.get('model'), { ok: true });
  assert.ok(good('model'));
  assert.equal(model.path('model'), file('model'));
  assert.deepEqual((await model.status()).model, { size: 400000, got: 400000, ready: true, busy: false, why: null });
  assert.ok(seen.some((s) => s.model.busy === 'downloading') && seen.some((s) => s.model.busy === 'checking'));
  assert.equal(seen.at(-1).model.busy, false);
  assert.ok(seen.length < 10);
});

test('a finished file already there is not downloaded again', async (t) => {
  const { model, dir, asked, file } = await setup(t);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file('model'), DATA.model);
  assert.equal((await model.status()).model.ready, true);
  assert.deepEqual(await model.get('model'), { ok: true });
  assert.equal(asked.length, 0);
});

test('a wrong checksum throws the download away', async (t) => {
  const { model, file } = await setup(t, (req, res, data) => serve(req, res, Buffer.alloc(data.length)));
  assert.deepEqual(await model.get('model'), { ok: false, why: 'broken' });
  assert.ok(!fs.existsSync(file('model')) && !fs.existsSync(`${file('model')}.part`));
  assert.deepEqual((await model.status()).model, { size: 400000, got: 0, ready: false, busy: false, why: 'broken' });
});

test('after a restart it asks only for the rest', async (t) => {
  const { model, asked, keep, good } = await setup(t);
  keep('model', DATA.model.subarray(0, 150000));
  assert.equal((await model.status()).model.got, 150000);
  assert.deepEqual(await model.get('model'), { ok: true });
  assert.deepEqual(asked, [['model', 'bytes=150000-']]);
  assert.ok(good('model'));
});

test('a server that sends everything again starts it afresh', async (t) => {
  const { model, keep, good } = await setup(t, (req, res, data) => res.end(data));
  keep('model', Buffer.alloc(150000));
  assert.deepEqual(await model.get('model'), { ok: true });
  assert.ok(good('model'));
});

test('a refused range starts it afresh', async (t) => {
  const { model, asked, keep, good } = await setup(t, (req, res, data) => (req.headers.range ? res.writeHead(416).end() : serve(req, res, data)));
  keep('model', Buffer.alloc(150000));
  assert.deepEqual(await model.get('model'), { ok: true });
  assert.deepEqual(asked.map((a) => a[1]), ['bytes=150000-', null]);
  assert.ok(good('model'));
});

test('a part file that is already whole is only checked', async (t) => {
  const { model, asked, keep, good } = await setup(t, serve, { space: () => 0 });
  keep('model', DATA.model);
  assert.deepEqual(await model.get('model'), { ok: true });
  assert.equal(asked.length, 0);
  assert.ok(good('model'));
});

test('dropped and stalled connections are picked up where they stopped', async (t) => {
  // More drops than there are waits, which is fine while data keeps arriving.
  const { model, asked, good } = await setup(t, (req, res, data, n) => {
    if (n === 2) return some(req, res, data, 50000, () => {});
    if (n <= 5) return some(req, res, data, 50000);
    return serve(req, res, data);
  });
  assert.deepEqual(await model.get('model'), { ok: true });
  assert.equal(asked.length, 6);
  assert.deepEqual(asked.map((a) => a[1]), [null, 'bytes=50000-', 'bytes=100000-', 'bytes=150000-', 'bytes=200000-', 'bytes=250000-']);
  assert.ok(good('model'));
});

test('with no connection it gives up after a few tries', async (t) => {
  const { model, asked } = await setup(t, (req, res) => res.destroy());
  assert.deepEqual(await model.get('model'), { ok: false, why: 'offline' });
  assert.equal(asked.length, 4);
  assert.equal((await model.status()).model.why, 'offline');
});

test('a missing file is not asked for again and again', async (t) => {
  const { model, asked } = await setup(t, (req, res) => res.writeHead(404).end());
  assert.deepEqual(await model.get('model'), { ok: false, why: 'other' });
  assert.equal(asked.length, 1);
});

test('pausing keeps what arrived, and it carries on later', async (t) => {
  let held = true;
  const { model, make, asked, good } = await setup(t, (req, res, data) => (held ? some(req, res, data, 100000, () => {}) : serve(req, res, data)), { stall: 5000 });
  const first = model.get('model');
  await until(async () => (await model.status()).model.got === 100000);
  model.pause();
  assert.deepEqual(await first, { ok: false, why: 'stopped' });
  assert.deepEqual((await model.status()).model, { size: 400000, got: 100000, ready: false, busy: false, why: 'stopped' });
  held = false;
  const later = make();
  assert.deepEqual(await later.get('model'), { ok: true });
  assert.equal(asked.at(-1)[1], 'bytes=100000-');
  assert.ok(good('model'));
});

test('pausing during a wait is immediate, and asking again straight away works', async (t) => {
  let down = true;
  const { model, asked } = await setup(t, (req, res, data) => (down ? res.destroy() : serve(req, res, data)), { waits: [60000] });
  const first = model.get('model');
  await until(() => asked.length === 1);
  await new Promise((r) => setTimeout(r, 30));
  model.pause();
  down = false;
  const again = model.get('model');
  assert.deepEqual(await first, { ok: false, why: 'stopped' });
  assert.deepEqual(await again, { ok: true });
  assert.equal((await model.status()).model.why, null);
});

test('one download at a time, and one promise for each part', async (t) => {
  let open = 0;
  let most = 0;
  const { model, asked } = await setup(t, (req, res, data) => {
    most = Math.max(most, ++open);
    setTimeout(() => { open--; serve(req, res, data); }, 30);
  });
  const a = model.get('model');
  const b = model.get('pages');
  assert.equal(model.get('model'), a);
  assert.equal(model.get('pages'), b);
  assert.equal((await model.status()).pages.busy, 'waiting');
  assert.deepEqual(await Promise.all([a, b]), [{ ok: true }, { ok: true }]);
  assert.equal(most, 1);
  assert.deepEqual(asked.map((x) => x[0]), ['model', 'pages']);
});

test('it wants room for the rest and 1 GB more', async (t) => {
  let free = 1e9 + 249999;
  const { model, asked, keep } = await setup(t, serve, { space: () => free });
  keep('model', DATA.model.subarray(0, 150000));
  assert.deepEqual(await model.get('model'), { ok: false, why: 'space' });
  assert.equal(asked.length, 0);
  free = 1e9 + 250000;
  assert.deepEqual(await model.get('model'), { ok: true });
});

test('a disk that fills up keeps what it has', async (t) => {
  const { model, file } = await setup(t);
  const { open } = fs.promises;
  t.mock.method(fs.promises, 'open', async (...args) => {
    const handle = await open(...args);
    let calls = 0;
    const write = handle.write.bind(handle);
    handle.write = async (chunk, at) => {
      if (calls++) throw Object.assign(new Error('full'), { code: 'ENOSPC' });
      return write(chunk, at);
    };
    return handle;
  });
  assert.deepEqual(await model.get('model'), { ok: false, why: 'space' });
  assert.ok(fs.statSync(`${file('model')}.part`).size > 0);
});

test('removing stops the download and takes only its own files', async (t) => {
  const { model, dir, file, keep } = await setup(t, (req, res, data) => (req.url === '/model' ? some(req, res, data, 1000, () => {}) : serve(req, res, data)), { stall: 5000 });
  await model.get('pages');
  keep('pages', Buffer.from('old'));
  fs.writeFileSync(path.join(dir, 'notes.txt'), 'mine');
  const going = model.get('model');
  await until(() => fs.existsSync(`${file('model')}.part`));
  assert.deepEqual(await model.remove(), { ok: true });
  assert.deepEqual(await going, { ok: false, why: 'stopped' });
  assert.deepEqual(fs.readdirSync(dir), ['notes.txt']);
  assert.equal((await model.status()).model.why, null);
});

test('status works before the folder exists, with the real free space', async () => {
  const model = createModel({ dir: path.join(temp(), 'not', 'there') });
  const status = await model.status();
  assert.ok(status.free > 0);
  assert.equal(status.model.got, 0);
  const broken = createModel({ dir: temp(), space: () => { throw new Error('no'); } });
  assert.equal((await broken.status()).free, 0);
});
