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
  again.set('n', 3);
  again.flush();
  assert.equal(JSON.parse(fs.readFileSync(`${file}.bak`, 'utf8')).n, 1);
});

test('requests cannot leave their folder', () => {
  assert.equal(inside('/a/b', '/c.pdf'), '/a/b/c.pdf');
  assert.equal(inside('/a/b', '/../secret'), null);
  assert.equal(inside('/a/b', '/../bc/x'), null);
});

test('course files: clone first, pull after, never touch a folder that is not a git copy', async () => {
  const userData = temp();
  const calls = [];
  const run = (_cmd, args, _opt, done) => { calls.push(args); if (args[0] === 'clone') fs.mkdirSync(path.join(args.at(-1), '.git'), { recursive: true }); done(null, '', ''); };
  const assets = createAssets({ root: temp(), userData, run });
  assert.equal(assets.status().ready, false);
  assert.deepEqual(await assets.install(), { ok: true });
  await assets.install();
  assert.deepEqual(calls.map((c) => (c[0] === '-C' ? c[2] : c[0])), ['clone', 'pull']);

  const other = temp();
  fs.mkdirSync(path.join(other, 'assets'));
  fs.writeFileSync(path.join(other, 'assets', 'mine.pdf'), 'x');
  assert.equal((await createAssets({ root: temp(), userData: other, run }).install()).ok, false);
  assert.equal(calls.length, 2);
});

test('a failed download reports git\'s last line', async () => {
  const run = (_c, _a, _o, done) => done(new Error('exit 128'), '', 'Cloning\nfatal: repository not found\n');
  const result = await createAssets({ root: temp(), userData: temp(), run }).install();
  assert.deepEqual(result, { ok: false, error: 'fatal: repository not found' });
});
