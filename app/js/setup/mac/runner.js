// Works through a module with the models on this Mac. First every part is set up, so the module can be used. Then what was
// written is checked in the background, one thing at a time, until it is done, paused or stuck.
import { SIZES } from '../engine.js';
import { MOSTLY } from '../reader.js';
import { CHECKS, unchecked } from './checks.js';
import { createMaker } from './maker.js';
import { createTalk, halt } from './talk.js';

// mac: { ask(body), embed(texts), stop(), awake(what) }, from the main process.
// modules() gives every module. textOf(code, file) is a saved text. kept is where replies wait until they are saved.
// fixed({ code, kind, sub, q, gone }) hears what a check changed. remember({ code, paused }) is what to carry on with next time.
export function createMacRunner({ engine, mac, page, maths, textOf, questionOf, modules = async () => [], kept, fixed = () => {}, remember = () => {} }) {
  const watchers = new Set();
  const state = { code: null, busy: false, checking: false, paused: false, left: 0, title: '', note: '', why: null, problems: null, percent: 0, done: false };
  const tell = (now) => { Object.assign(state, now); watchers.forEach((fn) => fn(state)); };
  let stopped = false;
  let working = Promise.resolve();
  let wanted = null;
  // Goes up each time something is started or stopped, so a start that was overtaken lets go.
  let turn = 0;
  const go = (run) => async (...args) => { if (stopped) throw halt('stopped'); const got = await run(...args); if (stopped) throw halt('stopped'); return got; };
  let files = {};
  // Whether the free model has to read a file's pages from their pictures.
  const scan = (file) => (files[file]?.scans || 0) >= (files[file]?.pages || 1) * MOSTLY;
  const say = (note) => tell({ note });
  const ask = go(mac.ask);
  const look = go((file, n) => page(file, n, { ask, say, scan: scan(file) }));
  const talk = createTalk({ ask, maths, kept });
  const maker = createMaker({ talk, embed: go(mac.embed), page: look, maths, textOf: (q) => questionOf(state.code, q), say });

  // One part of the first pass. Gives whether there is more.
  async function part(code) {
    const { step, mod, setup, progress } = await engine.look(code, SIZES.file);
    files = setup.files;
    if (!step) { tell({ done: true, percent: 100, title: '' }); return false; }
    tell({ title: step.title, percent: progress.percent, note: '' });
    const { text, also } = await maker.make(step, mod, setup);
    const saved = await engine.save(code, text, SIZES.file, { also, fewer: true });
    if (!saved.ok) throw Object.assign(new Error(saved.problems[0]), { why: 'stuck', problems: saved.problems });
    talk.clear();
    tell({ percent: saved.progress.percent, done: saved.progress.done });
    return !saved.progress.done;
  }

  async function wordsOn(ranges) {
    const out = [];
    for (const { file, pages: [from, to] } of ranges) for (let n = from; n <= to; n += 1) out.push((await look(file, n)).lines.map((l) => l.text).join('\n'));
    return out.join('\n\n');
  }

  // One check. Gives whether there is more to check in the module.
  async function check(code) {
    const { mod, setup } = await engine.look(code, SIZES.file);
    files = setup.files;
    const list = unchecked(mod, wanted?.code === code ? wanted.sub : null);
    tell({ code, left: list.length, title: '', note: '' });
    if (!list.length) return false;
    const [thing] = list;
    const found = await CHECKS[thing.kind].run(thing, { talk, maths, mod, setup, say, wordsOn, textOf: (file) => textOf(code, file) });
    await engine.edit(code, found.change);
    talk.clear();
    fixed({ code, kind: thing.kind, sub: thing.sub, q: thing.q, gone: found.gone || [], changed: !!found.fixed });
    tell({ left: list.length - 1 });
    return list.length > 1;
  }

  // The module the student is in comes first, then the others.
  async function checkAll() {
    for (;;) {
      const codes = (await modules()).filter((m) => unchecked(m).length).map((m) => m.code);
      const order = wanted && codes.includes(wanted.code) ? [wanted.code, ...codes.filter((c) => c !== wanted.code)] : codes;
      let any = false;
      for (const code of order) if (!stopped && await check(code)) { any = true; break; }
      if (stopped || !any) return;
    }
  }

  // Runs one piece of work after stopping whatever is going on, and says how it ended.
  async function begin(what, run) {
    const mine = ++turn;
    stopped = true;
    if (state.busy) mac.stop();
    // Said before waiting, so a second press finds it busy.
    tell({ busy: true, why: null, problems: null, ...what });
    await working;
    if (mine !== turn) { tell({ busy: false, checking: false, note: '' }); return undefined; }
    stopped = false;
    tell({ busy: true, why: null, problems: null, ...what });
    working = (async () => {
      try { await run(); } catch (e) {
        if (e.why !== 'stopped') tell({ why: e.why || 'other', problems: e.problems || [e.message] });
      }
      await Promise.resolve(mac.awake(null)).catch(() => {});
      tell({ busy: false, checking: false, note: '' });
    })();
    return working;
  }

  const runner = {
    state,
    watch(fn) { watchers.add(fn); return () => watchers.delete(fn); },
    // Sets a module up, then checks it. Checks that are going on for another one wait.
    async start(code) {
      if (state.busy && !state.checking) return;
      remember({ code, paused: false });
      await begin({ code, checking: false, paused: false, note: 'Starting', done: false }, async () => {
        await mac.awake('setup');
        while (!stopped && await part(code)) { /* on to the next */ }
      });
      if (stopped || state.why) return;
      remember({ code: null, paused: false });
      await runner.check();
    },
    async check() {
      if (state.busy) return;
      remember({ paused: false });
      await begin({ checking: true, paused: false }, async () => { await mac.awake('checks'); await checkAll(); });
    },
    // Pausing the checks lasts until they are started again. Stopping the first pass keeps what is saved.
    stop() {
      const { checking } = state;
      turn += 1;
      stopped = true;
      mac.stop();
      remember(checking ? { paused: true } : { code: null });
      if (checking) tell({ paused: true });
    },
    // Takes a module away with nothing being written to it. Checks on the other modules go on afterwards.
    async without(code, remove) {
      const { checking } = state;
      if (!state.busy || (!checking && state.code !== code)) return remove();
      turn += 1;
      stopped = true;
      mac.stop();
      if (!checking) remember({ code: null });
      await working;
      try { return await remove(); } finally { if (!state.paused) runner.check(); }
    },
    // What was going on when Noodle closed goes on again.
    async resume({ code = null, paused = false } = {}) {
      if (code && (await modules()).some((m) => m.code === code)) { await runner.start(code); return; }
      if (paused) tell({ paused: true }); else await runner.check();
    },
    // The subtopic the student has open is checked next.
    open(code, sub) { wanted = { code, sub }; },
  };
  return runner;
}
