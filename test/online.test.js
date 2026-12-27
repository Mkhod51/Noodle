import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createOnline } = require('../app/main/online.cjs');
const { readEvents } = require('../app/main/events.cjs');

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'noodle-'));
// Stands in for the Mac's own encryption.
const safeStorage = {
  isEncryptionAvailable: () => true,
  encryptString: (s) => Buffer.from([...s].reverse().join('')),
  decryptString: (b) => [...b.toString()].reverse().join(''),
};
const sse = (...events) => events.map((e) => `data: ${JSON.stringify(e)}\r\n\r\n`).join('');
const stream = (...pieces) => async () => ({ ok: true, status: 200, body: (async function* send() { for (const p of pieces) yield Buffer.from(p); }()) });
const refuse = (status, text = '') => async () => ({ ok: false, status, text: async () => (typeof text === 'string' ? text : JSON.stringify(text)) });
const hang = (_url, { signal }) => new Promise((_, no) => { signal.addEventListener('abort', () => no(new Error('aborted'))); });

const gem = (text, finishReason) => ({ candidates: [{ content: { parts: [{ text }] }, finishReason }] });
const delta = (text) => ({ type: 'response.output_text.delta', delta: text });
const block = (text) => ({ type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text } });
const stopped = (reason) => ({ type: 'message_delta', delta: { stop_reason: reason } });

const body = {
  system: 'Be brief.',
  messages: [
    { role: 'user', parts: [{ text: 'What is this?' }, { image: 'aW1n' }] },
    { role: 'assistant', parts: [{ text: 'A page.' }] },
    { role: 'user', parts: [{ text: 'And π?' }] },
  ],
};

const COMPANIES = {
  gemini: {
    url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite',
    post: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:streamGenerateContent?alt=sse',
    headers: (key) => ({ 'content-type': 'application/json', 'x-goog-api-key': key }),
    sent: {
      systemInstruction: { parts: [{ text: 'Be brief.' }] },
      contents: [
        { role: 'user', parts: [{ text: 'What is this?' }, { inlineData: { mimeType: 'image/jpeg', data: 'aW1n' } }] },
        { role: 'model', parts: [{ text: 'A page.' }] },
        { role: 'user', parts: [{ text: 'And π?' }] },
      ],
      generationConfig: { maxOutputTokens: 4096, thinkingConfig: { thinkingLevel: 'low' } },
      store: false,
    },
    whole: sse({ candidates: [{ content: { parts: [{ text: 'hidden', thought: true }] } }] }, gem('Half of π'), gem(' is right — né.', 'STOP')),
    long: sse(gem('Long', 'MAX_TOKENS')),
    some: sse(gem('Some')),
    refused: [sse(gem('', 'SAFETY')), sse({ promptFeedback: { blockReason: 'OTHER' } })],
    failures: [
      [400, { error: { message: 'API key not valid.', details: [{ reason: 'API_KEY_INVALID' }] } }, 'key'],
      [401, '', 'key'], [403, '', 'key'], [429, '', 'limit'], [404, '', 'model'], [500, '', 'busy'], [503, '', 'busy'],
      [400, 'User location is not supported for the API use.', 'other'],
      [402, { error: { code: 402, message: 'Your prepayment credits are depleted.' } }, 'credit'],
      [429, { error: { message: 'Your prepayment credits are depleted.' } }, 'credit'],
    ],
    events: [],
  },
  openai: {
    url: 'https://api.openai.com/v1/models/gpt-6-luna',
    post: 'https://api.openai.com/v1/responses',
    headers: (key) => ({ 'content-type': 'application/json', authorization: `Bearer ${key}` }),
    sent: {
      model: 'gpt-6-luna',
      instructions: 'Be brief.',
      input: [
        { role: 'user', content: [{ type: 'input_text', text: 'What is this?' }, { type: 'input_image', image_url: 'data:image/jpeg;base64,aW1n' }] },
        { role: 'assistant', content: 'A page.' },
        { role: 'user', content: [{ type: 'input_text', text: 'And π?' }] },
      ],
      stream: true,
      store: false,
      max_output_tokens: 4096,
      reasoning: { effort: 'low' },
    },
    whole: `${sse({ type: 'response.created' }, delta('Half of π'), delta(' is right — né.'), { type: 'response.completed' })}data: [DONE]\n\n`,
    long: sse(delta('Long'), { type: 'response.incomplete', response: { incomplete_details: { reason: 'max_output_tokens' } } }),
    some: sse(delta('Some')),
    refused: [
      sse({ type: 'response.incomplete', response: { incomplete_details: { reason: 'content_filter' } } }),
      sse({ type: 'response.refusal.delta', delta: 'No.' }, { type: 'response.completed' }),
    ],
    failures: [
      [401, { error: { code: 'invalid_api_key' } }, 'key'], [403, '', 'key'],
      [403, 'Country, region, or territory not supported', 'other'],
      [429, { error: { code: 'rate_limit_exceeded' } }, 'limit'],
      [429, { error: { type: 'insufficient_quota', code: 'insufficient_quota' } }, 'credit'],
      [429, { error: { type: 'insufficient_quota', code: 'credit_balance_exhausted' } }, 'credit'],
      [429, { error: { type: 'insufficient_quota', code: 'project_spend_limit_exceeded' } }, 'limit'],
      [404, { error: { code: 'model_not_found' } }, 'model'], [500, '', 'busy'], [503, '', 'busy'], [400, '', 'other'],
    ],
    events: [
      [{ type: 'response.failed', response: { error: { code: 'server_error' } } }, 'busy'],
      [{ type: 'response.failed', response: { error: { code: 'invalid_prompt' } } }, 'cut'],
      [{ type: 'error', code: 'rate_limit_exceeded' }, 'limit'],
      [{ type: 'error', error: { type: 'insufficient_quota', code: null } }, 'credit'],
    ],
  },
  claude: {
    url: 'https://api.anthropic.com/v1/models/claude-haiku-5-5',
    post: 'https://api.anthropic.com/v1/messages',
    headers: (key) => ({ 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2026-10-21' }),
    sent: {
      model: 'claude-haiku-5-5',
      max_tokens: 4096,
      system: 'Be brief.',
      messages: [
        { role: 'user', content: [{ type: 'text', text: 'What is this?' }, { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'aW1n' } }] },
        { role: 'assistant', content: [{ type: 'text', text: 'A page.' }] },
        { role: 'user', content: [{ type: 'text', text: 'And π?' }] },
      ],
      stream: true,
      output_config: { effort: 'low' },
    },
    whole: `event: message_start\n${sse({ type: 'message_start' }, { type: 'content_block_delta', delta: { type: 'thinking_delta', thinking: 'hidden' } }, block('Half of π'), block(' is right — né.'), stopped('end_turn'), { type: 'message_stop' })}`,
    long: sse(block('Long'), stopped('max_tokens')),
    some: sse(block('Some')),
    refused: [sse(stopped('refusal')), sse(stopped('model_context_window_exceeded'))],
    failures: [
      [401, '', 'key'], [403, '', 'key'], [429, '', 'limit'], [404, '', 'model'], [500, '', 'busy'], [529, '', 'busy'], [413, '', 'other'],
      [402, { error: { type: 'billing_error' } }, 'credit'],
      [400, { error: { type: 'invalid_request_error', message: 'Your credit balance is too low to access the Anthropic API.' } }, 'credit'],
      [400, { error: { type: 'invalid_request_error', message: 'max_tokens: Field required' } }, 'other'],
    ],
    events: [
      [{ type: 'error', error: { type: 'overloaded_error' } }, 'busy'],
      [{ type: 'error', error: { type: 'invalid_request_error' } }, 'cut'],
    ],
  },
};

async function withKey(who, fetch, more = {}) {
  const dir = temp();
  await createOnline({ dir, safeStorage, fetch: async () => ({ ok: true }) }).setKey(who, `${who}-made-up`);
  return createOnline({ dir, safeStorage, fetch, ...more });
}
const ask = async (online, who, id = 1) => {
  let text = '';
  const result = await online.ask(who, id, body, (more) => { text += more; });
  return { ...result, text };
};

for (const [who, company] of Object.entries(COMPANIES)) {
  const key = `${who}-made-up`;

  test(`${who}: a key is checked first, saved encrypted and can be removed`, async () => {
    const dir = temp();
    const asked = [];
    const make = (res) => createOnline({ dir, safeStorage, fetch: async (url, options) => { asked.push([url, options]); return res(); } });
    const bad = make(refuse(401));
    assert.deepEqual(await bad.setKey(who, key), { ok: false, why: 'key' });
    assert.deepEqual(await bad.setKey(who, 'two words'), { ok: false, why: 'key' });
    assert.equal(bad.status()[who], false);
    const good = make(async () => ({ ok: true }));
    assert.deepEqual(await good.setKey(who, `  ${key}\n`), { ok: true });
    assert.deepEqual(good.status(), { gemini: false, openai: false, claude: false, [who]: true });
    assert.equal(asked[1][0], company.url);
    assert.deepEqual(asked[1][1].headers, company.headers(key));
    assert.equal(asked[1][1].method, undefined);
    const file = path.join(dir, `${who}-key`);
    assert.ok(!fs.readFileSync(file, 'utf8').includes(key));
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    await good.setKey(who, '');
    assert.equal(good.status()[who], false);
    assert.equal(fs.existsSync(file), false);
  });

  test(`${who}: the request that is sent, and a reply cut into small pieces`, async () => {
    const bytes = Buffer.from(company.whole);
    const pieces = Array.from({ length: Math.ceil(bytes.length / 7) }, (_, i) => bytes.subarray(i * 7, i * 7 + 7));
    let sent;
    const online = await withKey(who, (url, options) => { sent = [url, options]; return stream(...pieces)(); });
    assert.deepEqual(await ask(online, who), { ok: true, text: 'Half of π is right — né.' });
    const [url, options] = sent;
    assert.equal(url, company.post);
    assert.ok(!url.includes(key));
    assert.equal(options.method, 'POST');
    assert.deepEqual(options.headers, company.headers(key));
    assert.deepEqual(JSON.parse(options.body), company.sent);
  });

  test(`${who}: each way of failing has a reason`, async () => {
    for (const [status, text, why] of company.failures) {
      assert.deepEqual(await ask(await withKey(who, refuse(status, text)), who), { ok: false, why, text: '' }, `${status} ${JSON.stringify(text)}`);
    }
    for (const [event, why] of company.events) {
      assert.equal((await ask(await withKey(who, stream(sse(event))), who)).why, why, JSON.stringify(event));
    }
    for (const reply of company.refused) assert.equal((await ask(await withKey(who, stream(reply)), who)).why, 'cut', reply);
    assert.deepEqual(await ask(await withKey(who, stream(company.long)), who), { ok: false, why: 'long', text: 'Long' });
    assert.deepEqual(await ask(await withKey(who, stream(company.some)), who), { ok: false, why: 'cut', text: 'Some' });
    assert.equal((await ask(await withKey(who, stream('data: {nonsense\n\n')), who)).why, 'other');
    const off = async () => { throw new Error('no internet'); };
    assert.equal((await ask(await withKey(who, off), who)).why, 'offline');
    assert.deepEqual(await createOnline({ dir: temp(), safeStorage, fetch: off }).setKey(who, key), { ok: false, why: 'offline' });
    assert.equal((await ask(createOnline({ dir: temp(), safeStorage, fetch: off }), who)).why, 'nokey');
    const shut = { ...safeStorage, decryptString: () => { throw new Error('denied'); } };
    const dir = temp();
    fs.writeFileSync(path.join(dir, `${who}-key`), 'sealed');
    assert.equal((await ask(createOnline({ dir, safeStorage: shut, fetch: off }), who)).why, 'locked');
    const none = { ...safeStorage, isEncryptionAvailable: () => false };
    assert.deepEqual(await createOnline({ dir: temp(), safeStorage: none, fetch: off }).setKey(who, key), { ok: false, why: 'lock' });
  });

  test(`${who}: stopping, and waiting too long, both end a reply`, async () => {
    const online = await withKey(who, hang);
    const going = ask(online, who, 7);
    online.stop(7);
    assert.equal((await going).why, 'stopped');
    assert.equal((await ask(await withKey(who, hang, { quiet: 20 }), who)).why, 'busy');
  });
}

test('each company only ever gets its own key, and a stand-in address can replace it', async () => {
  const dir = temp();
  const asked = [];
  const fetch = async (url, options) => { asked.push([url, JSON.stringify(options.headers)]); return url.includes('//stand-in') ? { ok: true, body: [] } : { ok: true }; };
  const online = createOnline({ dir, safeStorage, fetch });
  for (const who of Object.keys(COMPANIES)) await online.setKey(who, `${who}-made-up`);
  const local = createOnline({ dir, safeStorage, fetch, bases: { gemini: 'http://stand-in/g', openai: 'http://stand-in/o', claude: 'http://stand-in/c' } });
  for (const who of Object.keys(COMPANIES)) await ask(local, who);
  assert.equal(asked.length, 6);
  asked.forEach(([url, headers], i) => {
    const names = Object.keys(COMPANIES);
    const who = names[i % 3];
    if (i >= 3) assert.ok(url.startsWith(`http://stand-in/${who[0]}/`));
    for (const other of names) assert.equal(headers.includes(`${other}-made-up`), other === who);
    assert.ok(!url.includes('made-up'));
  });
  await online.setKey('openai', '');
  assert.deepEqual(online.status(), { gemini: true, openai: false, claude: true });
});

test('only the three companies can be asked', async () => {
  const online = createOnline({ dir: temp(), safeStorage, fetch: hang });
  assert.deepEqual(await online.setKey('../progress', 'x'), { ok: false, why: 'other' });
  assert.deepEqual(await online.ask('mac', 1, body, () => {}), { ok: false, why: 'other' });
});

test('a restricted OpenAI key that can ask but not look the model up is kept', async () => {
  const make = (scope) => createOnline({ dir: temp(), safeStorage, fetch: refuse(403, { error: { message: `You have insufficient permissions for this operation. Missing scopes: ${scope}.` } }) });
  assert.deepEqual(await make('api.model.read').setKey('openai', 'made-up'), { ok: true });
  assert.deepEqual(await make('model.request').setKey('openai', 'made-up'), { ok: false, why: 'key' });
});

test('a half line waits for the rest', () => {
  assert.deepEqual(readEvents('data: {"a":1}\n\ndata: {"b"'), { events: [{ a: 1 }], rest: 'data: {"b"' });
});
