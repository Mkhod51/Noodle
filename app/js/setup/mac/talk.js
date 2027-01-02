// Asks the free model things, and keeps what it said until the work is saved, so that stopping loses little.
import { reckoned } from './reckon.js';
import * as w from './writing.js';

// Something only the student can put right, such as a model that isn't there. The runner says so and stops.
export const halt = (why) => Object.assign(new Error(why), { why });

const keyOf = (body) => {
  const text = JSON.stringify(body);
  let [a, b] = [2166136261, 5381];
  for (let i = 0; i < text.length; i += 1) { a = Math.imul(a ^ text.charCodeAt(i), 16777619); b = Math.imul(b, 33) ^ text.charCodeAt(i); }
  return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}${text.length.toString(36)}`;
};

// `kept` is somewhere that outlives Noodle closing: { get(key), set(key, value), clear() }. heard(kind) hears of each reply.
export function createTalk({ ask, maths, kept = new Map(), heard = () => {} }) {
  async function once(body) {
    const key = keyOf(body);
    const had = kept.get(key);
    if (had) { heard(body.kind); return had; }
    let got = await ask(body);
    // The Mac was slow, or the model had only just started.
    if (!got.ok && ['busy', 'cut'].includes(got.why)) got = await ask(body);
    if (!got.ok && !['long', 'full'].includes(got.why)) throw halt(got.why);
    kept.set(key, got);
    heard(body.kind);
    return got;
  }
  // Anything that is worked out goes through the calculator.
  const WORKED = new Set(['answer', 'think', 'check', 'why']);
  const reply = (body) => (WORKED.has(body.kind) ? reckoned(once, body) : once(body));
  return {
    reply,
    // A reply in a fixed shape, or null when the model can't manage it.
    async shaped(body) {
      for (const seed of [body.seed, 11]) {
        const got = await reply({ ...body, ...(seed && { seed }) });
        if (got.ok) try { return w.mended(JSON.parse(got.text)); } catch { /* Another try. */ }
      }
      return null;
    },
    // Words with maths in that Noodle can show, or `otherwise` when two tries both went wrong. wrong(text) turns one away.
    async written(body, otherwise, wrong = () => false) {
      for (const seed of [undefined, 11]) {
        const got = await reply({ ...body, ...(seed && { seed }) });
        const text = got.ok ? w.safe(got.text) : '';
        if (text && !maths(text).length && !wrong(text)) return text;
      }
      return otherwise;
    },
    clear: () => kept.clear(),
  };
}

// A Map that is still there after Noodle closes, in the page's own storage. Full or broken storage only means asking again.
export function lasting(name, storage = globalThis.localStorage) {
  const mark = `${name}:`;
  const keys = () => Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter((k) => k.startsWith(mark));
  return {
    get(key) { try { return JSON.parse(storage.getItem(mark + key)) || undefined; } catch { return undefined; } },
    set(key, value) { try { storage.setItem(mark + key, JSON.stringify(value)); } catch { /* Asked again next time. */ } },
    clear() { try { for (const k of keys()) storage.removeItem(k); } catch { /* Nothing to clear. */ } },
  };
}
