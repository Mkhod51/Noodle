// Works through a module with an AI that Noodle can ask itself, one part after another, until it is done,
// stopped or stuck. Mistakes go back to the AI to put right, a few times at most.
import { fixPrompt } from './engine.js';

const SYSTEM = 'You set up modules for Noodle, a student’s study app. Follow the instructions in the message exactly. Reply with only the code block they describe.';
const TRIES = 3;

// `ask({ system, messages })` gives { ok, text } or { ok: false, why }. `picture(file, page)` gives a JPEG in base64.
export function createRunner({ engine, ask, picture, sleep = (ms) => new Promise((r) => { setTimeout(r, ms); }) }) {
  const watchers = new Set();
  const state = { code: null, busy: false, title: '', note: '', why: null, problems: null, percent: 0, done: false };
  const tell = (now) => { Object.assign(state, now); watchers.forEach((fn) => fn(state)); };
  let stopped = false;

  async function part(code) {
    const step = await engine.next(code);
    if (step.done) { tell({ done: true, percent: 100, title: '' }); return false; }
    tell({ title: step.title, percent: step.progress.percent, note: '' });
    const parts = [{ text: step.prompt }];
    for (const p of step.pictures) {
      try { parts.push({ text: `${p.file.split('/').at(-1)}, page ${p.page}:` }, { image: await picture(p.file, p.page) }); } catch { /* The text is still there. */ }
    }
    const messages = [{ role: 'user', parts }];
    let busy = 0;
    for (let tries = 1; tries <= TRIES;) {
      if (stopped) return false;
      const got = await ask({ system: SYSTEM, messages });
      if (stopped) return false;
      if (!got.ok) {
        // Too busy is worth a wait. Anything else needs the student.
        if (got.why === 'busy' && busy < 3) { busy += 1; tell({ note: 'Busy, trying again soon' }); await sleep(5000 * 3 ** busy); continue; }
        tell({ why: got.why });
        return false;
      }
      const saved = await engine.save(code, got.text);
      if (saved.ok) { tell({ percent: saved.progress.percent, done: saved.progress.done }); return !saved.progress.done; }
      if (tries === TRIES) { tell({ why: 'stuck', problems: saved.problems }); return false; }
      tell({ note: 'Fixing mistakes in the reply' });
      messages.push({ role: 'assistant', parts: [{ text: got.text }] }, { role: 'user', parts: [{ text: fixPrompt(saved.problems, step.code) }] });
      tries += 1;
    }
    return false;
  }

  return {
    state,
    watch(fn) { watchers.add(fn); return () => watchers.delete(fn); },
    async start(code) {
      if (state.busy) return;
      stopped = false;
      tell({ code, busy: true, why: null, problems: null, note: '', done: false });
      try { while (!stopped && await part(code)) { /* on to the next */ } } catch (e) { tell({ why: 'other', problems: [e.message] }); }
      tell({ busy: false, note: '' });
    },
    stop() { stopped = true; },
  };
}
