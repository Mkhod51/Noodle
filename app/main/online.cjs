// Talks to the company the student picked, so the page itself never needs a key or the internet.
// Each key is encrypted by macOS and kept in a file of its own, outside progress.json.
const fs = require('node:fs');
const path = require('node:path');
const { readEvents } = require('./events.cjs');

// What is particular to each company. read() gives the text in an event and, once known, how the reply ended: 'ok' or a reason.
const CONNECTORS = {
  gemini: require('./connectors/gemini.cjs'),
  openai: require('./connectors/openai.cjs'),
  claude: require('./connectors/claude.cjs'),
};
const QUIET = 45000;

function whyStatus(status) {
  if (status === 401 || status === 403) return 'key';
  if (status === 402) return 'credit';
  if (status === 429) return 'limit';
  if (status === 404) return 'model';
  return status >= 500 ? 'busy' : 'other';
}

function createOnline({ dir, safeStorage, fetch, bases = {}, quiet = QUIET }) {
  const running = new Map();
  const file = (who) => path.join(dir, `${who}-key`);
  const saved = (who) => fs.existsSync(file(who));
  const readKey = (who) => { try { return safeStorage.decryptString(fs.readFileSync(file(who))); } catch { return null; } };
  const send = (who, url, key, options = {}) => fetch(`${bases[who] || CONNECTORS[who].base}${url}`, { ...options, headers: { 'content-type': 'application/json', ...CONNECTORS[who].headers(key) } });
  const whyNot = (who, status, text) => CONNECTORS[who].whyNot(status, text) || whyStatus(status);

  return {
    status: () => Object.fromEntries(Object.keys(CONNECTORS).map((who) => [who, saved(who)])),

    // Asks the company whether the key works before saving it. An empty key takes the saved one away.
    async setKey(who, text) {
      if (!Object.hasOwn(CONNECTORS, who)) return { ok: false, why: 'other' };
      const key = String(text).trim();
      if (!key) { fs.rmSync(file(who), { force: true }); return { ok: true }; }
      if (!/^[\x21-\x7e]+$/.test(key)) return { ok: false, why: 'key' };
      if (!safeStorage.isEncryptionAvailable()) return { ok: false, why: 'lock' };
      try {
        const res = await send(who, CONNECTORS[who].check, key);
        if (!res.ok) {
          const said = await res.text();
          if (!CONNECTORS[who].usable?.(res.status, said)) return { ok: false, why: whyNot(who, res.status, said) };
        }
      } catch {
        return { ok: false, why: 'offline' };
      }
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(file(who), safeStorage.encryptString(key), { mode: 0o600 });
      return { ok: true };
    },

    // Calls onText with each piece as it arrives. The answer says how it ended.
    async ask(who, id, body, onText) {
      if (!Object.hasOwn(CONNECTORS, who)) return { ok: false, why: 'other' };
      const key = readKey(who);
      if (!key) return { ok: false, why: saved(who) ? 'locked' : 'nokey' };
      const stop = new AbortController();
      running.set(id, stop);
      let timer = null;
      let slow = false;
      const wait = () => { clearTimeout(timer); timer = setTimeout(() => { slow = true; stop.abort(); }, quiet); };
      let end = null;
      try {
        wait();
        const request = CONNECTORS[who].ask(body);
        const res = await send(who, request.path, key, { method: 'POST', body: JSON.stringify(request.body), signal: stop.signal });
        if (!res.ok) return { ok: false, why: whyNot(who, res.status, await res.text()) };
        const decoder = new TextDecoder();
        let rest = '';
        for await (const chunk of res.body) {
          wait();
          const read = readEvents(rest + decoder.decode(chunk, { stream: true }));
          rest = read.rest;
          for (const event of read.events) {
            const got = CONNECTORS[who].read(event);
            if (got.text) onText(got.text);
            // The first ending counts: a refusal is followed by an ordinary "completed".
            end ||= got.end;
          }
        }
        return end === 'ok' ? { ok: true } : { ok: false, why: end || 'cut' };
      } catch (e) {
        if (e instanceof SyntaxError) return { ok: false, why: 'other' };
        return { ok: false, why: slow ? 'busy' : stop.signal.aborted ? 'stopped' : 'offline' };
      } finally {
        clearTimeout(timer);
        running.delete(id);
      }
    },

    stop: (id) => running.get(id)?.abort(),
  };
}

module.exports = { createOnline };
