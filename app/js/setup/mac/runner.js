// Works through a module with the models on this Mac, one part after another, until it is done, stopped or stuck.
import { SIZES } from '../engine.js';
import { createMaker, halt } from './maker.js';

// mac: { ask(body), embed(texts), stop(), awake(on) }, from the main process.
export function createMacRunner({ engine, mac, page, maths, textOf }) {
  const watchers = new Set();
  const state = { code: null, busy: false, title: '', note: '', why: null, problems: null, percent: 0, done: false };
  const tell = (now) => { Object.assign(state, now); watchers.forEach((fn) => fn(state)); };
  let stopped = false;
  const go = (run) => async (...args) => { if (stopped) throw halt('stopped'); const got = await run(...args); if (stopped) throw halt('stopped'); return got; };
  const maker = createMaker({ ask: go(mac.ask), embed: go(mac.embed), page: go(page), maths, textOf: (q) => textOf(state.code, q), say: (note) => tell({ note }) });

  async function part(code) {
    const { step, mod, setup, progress } = await engine.look(code, SIZES.file);
    if (!step) { tell({ done: true, percent: 100, title: '' }); return false; }
    tell({ title: step.title, percent: progress.percent, note: '' });
    const { text, also } = await maker.make(step, mod, setup);
    const saved = await engine.save(code, text, SIZES.file, { also, fewer: true });
    if (!saved.ok) { tell({ why: 'stuck', problems: saved.problems }); return false; }
    maker.saved();
    tell({ percent: saved.progress.percent, done: saved.progress.done });
    return !saved.progress.done;
  }

  return {
    state,
    watch(fn) { watchers.add(fn); return () => watchers.delete(fn); },
    async start(code) {
      if (state.busy) return;
      stopped = false;
      tell({ code, busy: true, why: null, problems: null, note: 'Starting', done: false });
      try {
        await mac.awake(true);
        while (!stopped && await part(code)) { /* on to the next */ }
      } catch (e) {
        if (e.why !== 'stopped') tell({ why: e.why || 'other', problems: [e.message] });
      }
      await Promise.resolve(mac.awake(false)).catch(() => {});
      tell({ busy: false, note: '' });
    },
    stop() { stopped = true; mac.stop(); },
  };
}
