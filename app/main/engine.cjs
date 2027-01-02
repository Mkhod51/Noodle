const net = require('node:net');
const crypto = require('node:crypto');
const { readEvents } = require('./events.cjs');

const IDLE = 10 * 60 * 1000;
const START = 90000;
const QUIET = 120000;
// Room for the instructions, a page and a few messages. More would only take more memory.
const ROOM = 8192;
const LONGEST = 1024;
// Kept back for the reply when it thinks first.
const REPLY = 1500;
// How many texts are compared in one go.
const BATCH = 16;

const freePort = () => new Promise((resolve, reject) => {
  const server = net.createServer();
  server.once('error', reject);
  server.listen(0, '127.0.0.1', () => { const { port } = server.address(); server.close(() => resolve(port)); });
});

// Runs the free model on this Mac, using llama.cpp's own server. Only this app can talk to it: it listens on this Mac
// alone, and wants a password that is made up each time. It starts when it is needed and stops when it hasn't been for a while.
// `part` is which of the model's files to run. The matching model, 'match', is one of its own and only answers embed().
function createEngine({ bin, model, spawn, part = 'model', fetch = globalThis.fetch, idle = IDLE, start: patience = START, quiet = QUIET, port: pickPort = freePort }) {
  const running = new Map();
  let server = null;
  let resting = null;

  const close = () => {
    clearTimeout(resting);
    const old = server;
    server = null;
    if (old) old.gone ||= 'stopped';
    old?.child?.kill();
  };
  const settle = () => { clearTimeout(resting); if (server && !running.size) { resting = setTimeout(close, idle); resting.unref?.(); } };

  function open() {
    const file = model.path(part);
    const pages = part === 'model' ? model.path('pages') : null;
    if (server?.file === file && server.pages === pages) return server;
    // The part that sees pages was added or taken away since it started.
    close();
    const now = { file, pages, password: crypto.randomBytes(24).toString('hex'), gone: null };
    now.ready = (async () => {
      const port = await pickPort();
      // Closed again before it had begun.
      if (now.gone) return;
      now.url = `http://127.0.0.1:${port}`;
      now.child = spawn(bin, ['-m', file, ...(pages ? ['--mmproj', pages] : []), '--host', '127.0.0.1', '--port', String(port), '-c', String(ROOM), '-np', '1', '--no-ui',
        ...(part === 'match' ? ['--embeddings', '--pooling', 'last', '-b', String(ROOM), '-ub', '2048'] : ['--jinja']),
        // Sharp enough to read a page's formulas, and a third quicker than full size.
        '--image-max-tokens', '1100',
        // It keeps what it read before, to go back to a chat quickly. Left alone that grows to 8 GB, most of what a Mac has.
        '--cache-ram', '512',
        // If the app is ever killed, the model still lets go of its memory.
        '--sleep-idle-seconds', String(Math.round((idle * 1.5) / 1000))], {
        env: { ...process.env, LLAMA_API_KEY: now.password }, stdio: 'ignore',
      });
      const left = (signal) => { now.gone ||= signal === 'SIGKILL' ? 'memory' : 'engine'; if (server === now) server = null; };
      now.child.once('error', () => left());
      now.child.once('exit', (_code, signal) => left(signal));
      for (const end = Date.now() + patience; Date.now() < end && !now.gone;) {
        if (await fetch(`${now.url}/health`).then((r) => r.ok, () => false)) return;
        await new Promise((resolve) => setTimeout(resolve, 150));
      }
      now.gone ||= 'engine';
      now.child.kill();
      if (server === now) server = null;
    })();
    server = now;
    return now;
  }

  const say = ({ role, parts }) => ({
    role,
    content: parts.some((p) => p.image)
      ? parts.map((p) => (p.image ? { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${p.image}` } } : { type: 'text', text: p.text }))
      : parts.map((p) => p.text).join('\n\n'),
  });

  // Starts the server if it has to, does one piece of work with it, and says how that ended.
  async function work(id, run) {
    if (!model.path(part)) return { ok: false, why: 'nomodel' };
    const stop = new AbortController();
    running.set(id, stop);
    clearTimeout(resting);
    const stopped = new Promise((resolve) => { stop.signal.addEventListener('abort', resolve, { once: true }); });
    let now = null;
    let slow = false;
    let timer = null;
    const wait = () => { clearTimeout(timer); timer = setTimeout(() => { slow = true; stop.abort(); }, quiet); };
    try {
      now = open();
      await Promise.race([now.ready, stopped]);
      if (stop.signal.aborted) return { ok: false, why: 'stopped' };
      if (now.gone) return { ok: false, why: now.gone };
      wait();
      now.post ||= (address, body, signal) => fetch(`${now.url}${address}`, {
        method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${now.password}` }, body: JSON.stringify(body), signal,
      });
      return await run(now, stop.signal, wait);
    } catch {
      if (slow) return { ok: false, why: 'busy' };
      if (stop.signal.aborted) return { ok: false, why: 'stopped' };
      // The message about the server ending can be a moment behind the broken connection.
      await new Promise((resolve) => setTimeout(resolve, 100));
      return { ok: false, why: now?.gone || 'other' };
    } finally {
      clearTimeout(timer);
      running.delete(id);
      settle();
    }
  }

  return {
    close,
    // Loading takes some seconds, so it starts when the chat is opened rather than when something is sent.
    wake() { if (model.path(part)) { open(); settle(); } },
    stop: (id) => running.get(id)?.abort(),

    // Calls onText with each piece as it arrives. The answer says how it ended.
    // Setting up a module also uses these: `schema` is the shape the reply must have, `most` how long it may be,
    // `start` is what the reply already starts with, for the model to carry on from, `think` lets it think first, which is never shown, `seed` asks for a different try, and `letters` asks how likely each first word was, as { A: -0.1, ... }.
    ask: (id, { system, messages, start, schema, most, seed, letters, think }, onText) => work(id, async (now, signal, wait) => {
      const res = await now.post('/v1/chat/completions', {
        messages: [...(system ? [{ role: 'system', content: system }] : []), ...messages.map(say), ...(start ? [{ role: 'assistant', content: start }] : [])],
        stream: true, ...(seed ? { temperature: 0.7, top_p: 0.95, top_k: 20, min_p: 0 } : { temperature: 0 }), max_tokens: most || LONGEST,
        ...(seed && { seed }),
        ...(schema && { response_format: { type: 'json_schema', json_schema: { schema } } }),
        ...(letters && { logprobs: true, top_logprobs: 12 }),
        // Thinking first takes this small model minutes, so nobody who is waiting gets it.
        chat_template_kwargs: { enable_thinking: !!think },
        // It has to stop in time to write the reply, or there is none.
        ...(think && { reasoning_budget_tokens: Math.max(0, (most || LONGEST) - REPLY), reasoning_budget_message: '\nThat is enough thinking. I will write the answer now.\n' }),
      }, signal);
      // The conversation no longer fits.
      if (res.status === 400) return { ok: false, why: 'full' };
      if (!res.ok) return { ok: false, why: 'other' };
      const decoder = new TextDecoder();
      const odds = {};
      let rest = '';
      let end = null;
      let first = true;
      let opening = true;
      for await (const chunk of res.body) {
        wait();
        const read = readEvents(rest + decoder.decode(chunk, { stream: true }));
        rest = read.rest;
        for (const event of read.events) {
          const reply = event.choices?.[0];
          const list = letters && first && reply?.logprobs?.content?.[0]?.top_logprobs;
          // "D" and " D" are one letter. The likelier comes first.
          if (list) { first = false; for (const { token, logprob } of list) odds[token.trim()] ??= logprob; }
          let said = reply?.delta?.content;
          // Some versions say the start again first.
          if (said && start && opening && said.startsWith(start)) said = said.slice(start.length);
          if (said) { opening = false; onText(said); }
          end = reply?.finish_reason || end;
        }
      }
      if (letters) return end ? { ok: true, letters: odds } : { ok: false, why: 'cut' };
      return end === 'stop' ? { ok: true } : { ok: false, why: end === 'length' ? 'long' : 'cut' };
    }),

    // What each text is about, as a list of numbers to compare with another's.
    embed: (id, texts) => work(id, async (now, signal, wait) => {
      const vectors = [];
      for (let at = 0; at < texts.length; at += BATCH) {
        const res = await now.post('/v1/embeddings', { input: texts.slice(at, at + BATCH) }, signal);
        if (!res.ok) return { ok: false, why: res.status === 400 ? 'long' : 'other' };
        const { data } = await res.json();
        wait();
        vectors.push(...data.sort((a, b) => a.index - b.index).map((x) => x.embedding));
      }
      return { ok: true, vectors };
    }),
  };
}

module.exports = { createEngine };
