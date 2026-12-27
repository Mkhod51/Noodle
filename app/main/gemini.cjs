const fs = require('node:fs');
const path = require('node:path');

// Google's quick, light model. If it is ever retired, take the current Flash-Lite from https://ai.google.dev/gemini-api/docs/models
const MODEL = 'gemini-3.5-flash-lite';
const BASE = 'https://generativelanguage.googleapis.com/v1beta';
const QUIET = 45000;

// Google streams lines that start with "data: ". Gives back what arrived whole, and the half line still coming.
function readEvents(buffer) {
  const lines = buffer.split(/\r?\n/);
  const rest = lines.pop();
  return { events: lines.filter((l) => l.startsWith('data:')).map((l) => JSON.parse(l.slice(5))), rest };
}

function whyNot(status, text) {
  if (/API_KEY_INVALID|API key/i.test(text) || status === 401 || status === 403) return 'key';
  if (status === 429) return 'limit';
  if (status === 404) return 'model';
  return status >= 500 ? 'busy' : 'other';
}

// Talks to Gemini, so the page itself never needs the key or the internet.
// The key is encrypted by macOS and kept in a file of its own, outside progress.json.
function createGemini({ file, safeStorage, fetch, base = BASE, quiet = QUIET }) {
  const running = new Map();
  const ready = () => fs.existsSync(file);
  const readKey = () => { try { return safeStorage.decryptString(fs.readFileSync(file)); } catch { return null; } };
  const send = (url, key, options = {}) => fetch(`${base}${url}`, { ...options, headers: { 'content-type': 'application/json', 'x-goog-api-key': key } });

  return {
    status: () => ({ ready: ready() }),

    // Asks Google whether the key works before saving it. An empty key takes the saved one away.
    async setKey(text) {
      const key = String(text).trim();
      if (!key) { fs.rmSync(file, { force: true }); return { ok: true }; }
      if (!/^[\x21-\x7e]+$/.test(key)) return { ok: false, why: 'key' };
      if (!safeStorage.isEncryptionAvailable()) return { ok: false, why: 'lock' };
      try {
        const res = await send(`/models/${MODEL}`, key);
        if (!res.ok) return { ok: false, why: whyNot(res.status, await res.text()) };
      } catch {
        return { ok: false, why: 'offline' };
      }
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, safeStorage.encryptString(key), { mode: 0o600 });
      return { ok: true };
    },

    // Calls onText with each piece as it arrives. The answer says how it ended.
    async ask(id, body, onText) {
      const key = readKey();
      if (!key) return { ok: false, why: ready() ? 'locked' : 'key' };
      const stop = new AbortController();
      running.set(id, stop);
      let timer = null;
      let slow = false;
      const wait = () => { clearTimeout(timer); timer = setTimeout(() => { slow = true; stop.abort(); }, quiet); };
      let end = null;
      try {
        wait();
        const res = await send(`/models/${MODEL}:streamGenerateContent?alt=sse`, key, { method: 'POST', body: JSON.stringify(body), signal: stop.signal });
        if (!res.ok) return { ok: false, why: whyNot(res.status, await res.text()) };
        const decoder = new TextDecoder();
        let rest = '';
        for await (const chunk of res.body) {
          wait();
          const read = readEvents(rest + decoder.decode(chunk, { stream: true }));
          rest = read.rest;
          for (const event of read.events) {
            const reply = event.candidates?.[0];
            const text = (reply?.content?.parts || []).filter((p) => p.text && !p.thought).map((p) => p.text).join('');
            if (text) onText(text);
            end = reply?.finishReason || (event.promptFeedback?.blockReason ? 'BLOCKED' : end);
          }
        }
        return end === 'STOP' ? { ok: true } : { ok: false, why: end === 'MAX_TOKENS' ? 'long' : 'cut' };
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

module.exports = { createGemini, readEvents, MODEL };
