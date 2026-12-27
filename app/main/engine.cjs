const net = require('node:net');
const crypto = require('node:crypto');
const { readEvents } = require('./events.cjs');

const IDLE = 10 * 60 * 1000;
const START = 90000;
const QUIET = 120000;
// Room for the instructions, a page and a few messages. More would only take more memory.
const ROOM = 8192;
const LONGEST = 1024;

const freePort = () => new Promise((resolve, reject) => {
  const server = net.createServer();
  server.once('error', reject);
  server.listen(0, '127.0.0.1', () => { const { port } = server.address(); server.close(() => resolve(port)); });
});

// Runs the free model on this Mac, using llama.cpp's own server. Only this app can talk to it: it listens on this Mac
// alone, and wants a password that is made up each time. It starts when it is needed and stops when it hasn't been for a while.
function createEngine({ bin, model, spawn, fetch = globalThis.fetch, idle = IDLE, start: patience = START, quiet = QUIET, port: pickPort = freePort }) {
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
    const file = model.path('model');
    const pages = model.path('pages');
    if (server?.file === file && server.pages === pages) return server;
    // The part that sees pages was added or taken away since it started.
    close();
    const now = { file, pages, password: crypto.randomBytes(24).toString('hex'), gone: null };
    now.ready = (async () => {
      const port = await pickPort();
      // Closed again before it had begun.
      if (now.gone) return;
      now.url = `http://127.0.0.1:${port}`;
      now.child = spawn(bin, ['-m', file, ...(pages ? ['--mmproj', pages] : []), '--host', '127.0.0.1', '--port', String(port), '-c', String(ROOM), '-np', '1', '--jinja', '--no-ui',
        // Sharp enough to read a page's formulas, and a third quicker than full size.
        '--image-max-tokens', '1100',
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

  return {
    close,
    // Loading takes some seconds, so it starts when the chat is opened rather than when something is sent.
    wake() { if (model.path('model')) { open(); settle(); } },
    stop: (id) => running.get(id)?.abort(),

    // Calls onText with each piece as it arrives. The answer says how it ended.
    async ask(id, body, onText) {
      if (!model.path('model')) return { ok: false, why: 'nomodel' };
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
        const res = await fetch(`${now.url}/v1/chat/completions`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${now.password}` },
          body: JSON.stringify({
            messages: [{ role: 'system', content: body.system }, ...body.messages.map(say)],
            stream: true, temperature: 0, max_tokens: LONGEST,
            // Thinking first would take this small model a minute or more.
            chat_template_kwargs: { enable_thinking: false },
          }),
          signal: stop.signal,
        });
        // The conversation no longer fits.
        if (res.status === 400) return { ok: false, why: 'long' };
        if (!res.ok) return { ok: false, why: 'other' };
        const decoder = new TextDecoder();
        let rest = '';
        let end = null;
        for await (const chunk of res.body) {
          wait();
          const read = readEvents(rest + decoder.decode(chunk, { stream: true }));
          rest = read.rest;
          for (const event of read.events) {
            const reply = event.choices?.[0];
            if (reply?.delta?.content) onText(reply.delta.content);
            end = reply?.finish_reason || end;
          }
        }
        return end === 'stop' ? { ok: true } : { ok: false, why: end === 'length' ? 'long' : 'cut' };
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
    },
  };
}

module.exports = { createEngine };
