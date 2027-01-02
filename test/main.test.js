import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createStore } = require('../app/main/store.cjs');
const { createAssets } = require('../app/main/assets.cjs');
const { inside } = require('../app/main/paths.cjs');
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'noodle-'));

test('progress survives a restart', () => {
  const file = path.join(temp(), 'deep', 'progress.json');
  const store = createStore(file);
  store.set('done', { 'cs275/t01-01': true });
  store.flush();
  assert.deepEqual(createStore(file).get('done'), { 'cs275/t01-01': true });
});

test('a save that fails is said once, and tried again until it works', async () => {
  const file = path.join(temp(), 'progress.json');
  const said = [];
  const store = createStore(file, 5, { failed: (e) => said.push(e.code), again: 10 });
  // A folder in the way stands in for a full disk.
  fs.mkdirSync(`${file}.tmp`);
  store.set('n', 1);
  await new Promise((done) => setTimeout(done, 60));
  assert.equal(said.length, 1);
  store.set('n', 2);
  store.flush();
  fs.renameSync(`${file}.tmp`, `${file}.moved`);
  await new Promise((done) => setTimeout(done, 60));
  assert.equal(createStore(file).get('n'), 2);
  assert.equal(said.length, 1);
});

test('a damaged file falls back to the last good copy', () => {
  const file = path.join(temp(), 'progress.json');
  const store = createStore(file);
  store.set('n', 1);
  store.flush();
  store.set('n', 2);
  store.flush();
  fs.writeFileSync(file, '{"n": ');
  const again = createStore(file);
  assert.equal(again.get('n'), 1);
  assert.deepEqual([fs.readFileSync(again.damaged.file, 'utf8'), again.damaged.rescued], ['{"n": ', true]);
  again.set('n', 3);
  again.flush();
  assert.equal(JSON.parse(fs.readFileSync(`${file}.bak`, 'utf8')).n, 1);
});

test('a damaged file with no good copy is kept beside the new one', () => {
  const file = path.join(temp(), 'progress.json');
  assert.equal(createStore(file).damaged, null);
  fs.writeFileSync(file, '{"done": {"a": tru');
  const store = createStore(file);
  store.set('n', 1);
  store.flush();
  assert.equal(store.damaged.rescued, false);
  assert.equal(fs.readFileSync(store.damaged.file, 'utf8'), '{"done": {"a": tru');
  assert.equal(createStore(file).damaged, null);
});

test('requests cannot leave their folder', () => {
  assert.equal(inside('/a/b', '/c.pdf'), '/a/b/c.pdf');
  assert.equal(inside('/a/b', '/../secret'), null);
  assert.equal(inside('/a/b', '/../bc/x'), null);
});

test('only a modules folder that is a git copy is ever pulled', async () => {
  const userData = temp();
  const calls = [];
  const run = (_cmd, args, _opt, done) => { calls.push(args[2]); done(null, '', ''); };
  const assets = createAssets({ root: temp(), userData, run });
  assert.equal(assets.dir(), path.join(userData, 'assets'));
  assert.equal(assets.status().git, false);
  assert.equal((await assets.update()).ok, false);
  fs.mkdirSync(path.join(userData, 'assets', '.git'), { recursive: true });
  assert.deepEqual(await assets.update(), { ok: true });
  assert.deepEqual(calls, ['pull']);
});

test('a failed update reports git\'s last line', async () => {
  const userData = temp();
  fs.mkdirSync(path.join(userData, 'assets', '.git'), { recursive: true });
  const run = (_c, _a, _o, done) => done(new Error('exit 128'), '', 'Fetching\nfatal: repository not found\n');
  assert.deepEqual(await createAssets({ root: temp(), userData, run }).update(), { ok: false, error: 'fatal: repository not found' });
});
