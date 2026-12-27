import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const { createGemini, readEvents } = createRequire(import.meta.url)('../app/main/gemini.cjs');
const temp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'noodle-')), 'gemini-key');
// Stands in for the Mac's own encryption.
const safeStorage = {
  isEncryptionAvailable: () => true,
  encryptString: (s) => Buffer.from([...s].reverse().join('')),
  decryptString: (b) => [...b.toString()].reverse().join(''),
};
const line = (text, finishReason) => `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text }] }, finishReason }] })}\r\n\r\n`;
const reply = (...pieces) => async () => ({ ok: true, status: 200, body: (async function* send() { for (const p of pieces) yield Buffer.from(p); }()) });

async function withKey(fetch, more = {}) {
  const file = temp();
  await createGemini({ file, safeStorage, fetch: async () => ({ ok: true }) }).setKey('made-up-key');
  return createGemini({ file, safeStorage, fetch, ...more });
}
const ask = async (gemini, id = 1) => {
  let text = '';
  const result = await gemini.ask(id, {}, (more) => { text += more; });
  return { ...result, text };
};

test('a key is checked first, saved encrypted and can be removed', async () => {
  const file = temp();
  const asked = [];
  const make = (res) => createGemini({ file, safeStorage, fetch: async (url, options) => { asked.push([url, options.headers['x-goog-api-key']]); return res; } });
  const bad = make({ ok: false, status: 400, text: async () => 'API_KEY_INVALID' });
  assert.deepEqual(await bad.setKey('made-up-key'), { ok: false, why: 'key' });
  assert.equal(bad.status().ready, false);
  const good = make({ ok: true });
  assert.deepEqual(await good.setKey('  made-up-key\n'), { ok: true });
  assert.equal(good.status().ready, true);
  assert.equal(asked[1][1], 'made-up-key');
  assert.ok(!asked[1][0].includes('made-up-key'));
  assert.ok(!fs.readFileSync(file, 'utf8').includes('made-up-key'));
  await good.setKey('');
  assert.equal(good.status().ready, false);
});

test('a reply is read however its pieces are cut up', async () => {
  const whole = line('Half of π') + line(' is right.', 'STOP');
  const bytes = Buffer.from(whole);
  const pieces = Array.from({ length: Math.ceil(bytes.length / 7) }, (_, i) => bytes.subarray(i * 7, i * 7 + 7));
  assert.deepEqual(await ask(await withKey(reply(...pieces))), { ok: true, text: 'Half of π is right.' });
  assert.deepEqual(readEvents('data: {"a":1}\n\ndata: {"b"'), { events: [{ a: 1 }], rest: 'data: {"b"' });
});

test('each way of failing has a reason', async () => {
  const fail = (status, text = '') => withKey(async () => ({ ok: false, status, text: async () => text }));
  assert.equal((await ask(await fail(403))).why, 'key');
  assert.equal((await ask(await fail(429))).why, 'limit');
  assert.equal((await ask(await fail(404))).why, 'model');
  assert.equal((await ask(await fail(503))).why, 'busy');
  assert.equal((await ask(await withKey(async () => { throw new Error('no internet'); }))).why, 'offline');
  assert.deepEqual(await ask(await withKey(reply(line('Long', 'MAX_TOKENS')))), { ok: false, why: 'long', text: 'Long' });
  assert.equal((await ask(await withKey(reply(line('Some'))))).why, 'cut');
  assert.equal((await ask(createGemini({ file: temp(), safeStorage }))).why, 'key');
});

test('stopping, and waiting too long, both end a reply', async () => {
  const hang = (_url, { signal }) => new Promise((_, no) => { signal.addEventListener('abort', () => no(new Error('aborted'))); });
  const gemini = await withKey(hang);
  const going = ask(gemini, 7);
  gemini.stop(7);
  assert.equal((await going).why, 'stopped');
  assert.equal((await ask(await withKey(hang, { quiet: 20 }))).why, 'busy');
});
