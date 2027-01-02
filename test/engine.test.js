import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';

const { createEngine } = createRequire(import.meta.url)('../app/main/engine.cjs');
const line = (content, finish_reason = null) => `data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason }] })}\n\n`;
const reply = (...pieces) => ({ ok: true, status: 200, body: (async function* send() { for (const p of pieces) yield Buffer.from(p); }()) });
const body = { system: 'Be kind', messages: [{ role: 'user', parts: [{ text: 'This page' }, { image: 'abc' }, { text: 'Why?' }] }] };

// Stands in for the server: `answer` is what it says to a question.
function make(answer, more = {}) {
  const seen = { started: [], asked: [], killed: 0, files: { model: '/m.gguf', pages: null } };
  const spawn = (_bin, args, options) => {
    const child = Object.assign(new EventEmitter(), { kill() { seen.killed += 1; child.emit('exit', null, 'SIGTERM'); } });
    seen.child = child;
    seen.started.push({ args, options });
    return child;
  };
  const fetch = async (url, options) => {
    if (url.endsWith('/health')) return { ok: !more.sick };
    seen.asked.push({ url, options, body: JSON.parse(options.body) });
    return answer(options, seen);
  };
  const engine = createEngine({ bin: 'llama', model: { path: (part) => seen.files[part] }, spawn, fetch, port: async () => 4321, ...more });
  const ask = async (id = 1) => { let text = ''; const result = await engine.ask(id, body, (t) => { text += t; }); return { ...result, text }; };
  return { engine, ask, seen };
}

test('a reply can carry on from a start, whether or not the server says the start again', async () => {
  for (const pieces of [[' more', ' tea'], ['Two cups', ' more', ' tea']]) {
    const { engine, seen } = make(() => reply(...pieces.map((p) => line(p)), line('.', 'stop')));
    let text = '';
    await engine.ask(1, { ...body, start: 'Two cups' }, (t) => { text += t; });
    assert.equal(text, ' more tea.');
    assert.deepEqual(seen.asked[0].body.messages.at(-1), { role: 'assistant', content: 'Two cups' });
  }
});

test('it starts once, on this Mac only, with a password that is not on the command line', async () => {
  const { ask, seen, engine } = make(() => reply(line('Not '), line('quite', 'stop'), 'data: [DONE]\n\n'));
  assert.deepEqual(await ask(), { ok: true, text: 'Not quite' });
  await ask();
  assert.equal(seen.started.length, 1);
  const [{ args, options }] = seen.started;
  assert.equal(args[args.indexOf('--host') + 1], '127.0.0.1');
  // Left to itself it would fill 8 GB with what it read before.
  assert.equal(args[args.indexOf('--cache-ram') + 1], '512');
  assert.ok(options.env.LLAMA_API_KEY.length >= 32 && !args.includes(options.env.LLAMA_API_KEY));
  assert.equal(seen.asked[0].options.headers.authorization, `Bearer ${options.env.LLAMA_API_KEY}`);
  assert.deepEqual(seen.asked[0].body.messages[0], { role: 'system', content: 'Be kind' });
  assert.equal(seen.asked[0].body.messages[1].content[1].image_url.url, 'data:image/jpeg;base64,abc');
  engine.close();
  assert.equal(seen.killed, 1);
});

test('adding the part that sees pages starts it again', async () => {
  const { ask, seen, engine } = make(() => reply(line('Yes', 'stop')));
  await ask();
  seen.files.pages = '/p.gguf';
  await ask();
  assert.equal(seen.started.length, 2);
  assert.ok(seen.started[1].args.includes('/p.gguf'));
  engine.close();
});

test('opening the chat gets it ready, and asking then does not start another', async () => {
  const { ask, seen, engine } = make(() => reply(line('Yes', 'stop')));
  engine.wake();
  assert.equal((await ask()).ok, true);
  assert.equal(seen.started.length, 1);
  engine.close();
  seen.files.model = null;
  engine.wake();
  assert.equal(seen.started.length, 1);
});

test('closing it before it has begun leaves nothing running', async () => {
  const { ask, seen, engine } = make(() => reply(line('Yes', 'stop')));
  const going = ask();
  engine.close();
  assert.equal((await going).why, 'stopped');
  assert.equal(seen.started.length, 0);
});

test('it stops after a quiet spell, and starts again when asked', async () => {
  const { ask, seen, engine } = make(() => reply(line('Yes', 'stop')), { idle: 10 });
  await ask();
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.equal(seen.killed, 1);
  assert.equal((await ask()).ok, true);
  assert.equal(seen.started.length, 2);
  engine.close();
});

test('each way of failing has a reason', async () => {
  const why = async (answer, more) => { const { ask, engine } = make(answer, more); const result = await ask(); engine.close(); return result.why; };
  assert.equal(await why(() => reply(line('Long', 'length'))), 'long');
  assert.equal(await why(() => reply(line('Some'))), 'cut');
  assert.equal(await why(() => ({ ok: false, status: 400 })), 'full');
  assert.equal(await why(() => reply(), { sick: true, start: 20 }), 'engine');
  assert.equal(await why((_o, seen) => { seen.child.emit('exit', null, 'SIGKILL'); throw new Error('gone'); }), 'memory');
  const none = make(() => reply());
  none.seen.files.model = null;
  assert.equal((await none.ask()).why, 'nomodel');
  assert.equal(none.seen.started.length, 0);
});

test('stopping, and waiting too long, both end a reply', async () => {
  const hang = ({ signal }) => new Promise((_, no) => { signal.addEventListener('abort', () => no(new Error('aborted'))); });
  const { engine, ask } = make(hang);
  const going = ask(7);
  setTimeout(() => engine.stop(7), 20);
  assert.equal((await going).why, 'stopped');
  const slow = make(hang, { quiet: 20 });
  assert.equal((await slow.ask()).why, 'busy');
  engine.close();
  slow.engine.close();
});

test('a reply can be held to a shape, and its first letter weighed', async () => {
  const top = [{ token: 'B', logprob: -0.1 }, { token: ' A', logprob: -2 }, { token: ' B', logprob: -5 }];
  const { engine, seen } = make(() => reply(`data: ${JSON.stringify({ choices: [{ delta: { content: 'B' }, logprobs: { content: [{ top_logprobs: top }] }, finish_reason: 'length' }] })}\n\n`));
  assert.deepEqual(await engine.ask(1, { messages: body.messages, letters: true, most: 1 }, () => {}), { ok: true, letters: { B: -0.1, A: -2 } });
  await engine.ask(1, { messages: body.messages, schema: { type: 'string' }, seed: 3 }, () => {});
  await engine.ask(1, { messages: body.messages, think: true, most: 5800 }, () => {});
  const [one, two, three] = seen.asked.map((x) => x.body);
  assert.ok(one.logprobs && one.max_tokens === 1 && one.temperature === 0 && one.messages[0].role === 'user');
  assert.equal(two.chat_template_kwargs.enable_thinking, false);
  // A think leaves room for the reply.
  assert.deepEqual([two.reasoning_budget_tokens, three.chat_template_kwargs.enable_thinking, three.reasoning_budget_tokens], [undefined, true, 4300]);
  assert.deepEqual([two.response_format.json_schema.schema, two.seed, two.temperature > 0], [{ type: 'string' }, 3, true]);
  engine.close();
});

test('the matching model runs by itself and gives numbers for each text', async () => {
  const { engine, seen } = make((options) => ({ ok: true, status: 200, json: async () => ({ data: JSON.parse(options.body).input.map((t, index) => ({ index, embedding: [t.length] })).reverse() }) }), { part: 'match' });
  assert.equal((await engine.embed(1, ['a'])).why, 'nomodel');
  seen.files.match = '/e.gguf';
  const texts = Array.from({ length: 20 }, (_, i) => 'x'.repeat(i));
  assert.deepEqual(await engine.embed(1, texts), { ok: true, vectors: texts.map((t) => [t.length]) });
  assert.equal(seen.asked.length, 2);
  assert.ok(seen.started[0].args.includes('--embeddings') && !seen.started[0].args.includes('--jinja'));
  engine.close();
});
