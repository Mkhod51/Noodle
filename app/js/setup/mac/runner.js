// Works through a module with the models on this Mac. First every part is set up, so the module can be used. Then what was
// written is checked in the background, one thing at a time, until it is done, paused or stuck.
import { withListings } from '../code.js';
import { SIZES } from '../engine.js';
import { MOSTLY } from '../reader.js';
import { after, checkingOf, createPace, planOf } from '../pace.js';
import { CHECKS, unchecked } from './checks.js';
import { createMaker } from './maker.js';
import { createTalk, halt } from './talk.js';

// mac: { ask(body), embed(texts), stop(), awake(what) }, from the main process.
// modules() gives every module. textOf(code, file) is a saved text. kept is where replies wait until they are saved.
// fixed({ code, kind, sub, q, gone }) hears what a check changed. pace knows how
// fast this Mac is, and `time` and `later` in the state are the seconds left of this pass and of the checks after it. remember({ code, paused }) is what to carry on with next time.
export function createMacRunner({ engine, mac, page, maths, textOf, questionOf, modules = async () => [], kept, fixed = () => {}, remember = () => {}, pace = createPace() }) {
  const watchers = new Set();
  const state = { code: null, busy: false, checking: false, paused: false, left: 0, title: '', note: '', why: null, problems: null, percent: 0, done: false, time: null, later: null };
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
  // What the part being worked on has asked so far, and the module as it was last saved.
  let asked = {};
  let plan = null;
  const ask = go(async (body) => {
    const from = Date.now();
    const got = await mac.ask(body);
    if (got.ok) pace.saw(body.kind, (Date.now() - from) / 1000);
    return got;
  });
  const heard = (kind) => { asked[kind] = (asked[kind] || 0) + 1; estimate(); };
  const look = go(async (file, n) => { const got = await page(file, n, { ask, say, scan: scan(file) }); if (scan(file) && !state.checking) heard('page'); return got; });
  const talk = createTalk({ ask, maths, kept, heard });

  // How far along this is and how long is left. It never goes backwards, even when a file turns out longer than it looked.
  function estimate() {
    if (!plan) return;
    const { done, left } = after(plan, asked);
    if (state.checking) { tell({ time: pace.knows() ? pace.time(left) : null }); return; }
    const [had, more] = [pace.time(done), pace.time(left)];
    tell({ percent: Math.max(state.percent, Math.min(99, Math.floor((100 * had) / (had + more || 1)))), time: pace.knows() ? more : null, later: pace.knows() ? pace.time(plan.checks) : null });
  }
  // What is in the files still to come, by looking through them while the free model is busy, which makes the time left right.
  const counts = new Map();
  let made = null;
  function replan() {
    const [mod, setup] = made;
    plan = planOf(mod, setup, scan, (file) => counts.get(file));
    plan.checks = checkingOf([...unchecked(mod), ...Array.from({ length: Math.round(plan.left.name || 0) }, () => ({ kind: 'quiz' })), ...Array.from({ length: Math.round(plan.left.answer || 0) }, () => ({ kind: 'answer' }))]);
    estimate();
  }
  async function lookAhead(code, mine) {
    const { setup } = await engine.look(code, SIZES.file);
    const [notes, rest] = [['notes'], ['sheet', 'paper', 'solutions']].map((kinds) => Object.entries(setup.files).filter(([file, f]) => kinds.includes(f.kind) && !f.read && !counts.has(file) && (f.scans || 0) < f.pages * MOSTLY));
    for (const [file, f] of [...rest, ...notes]) {
      try {
        const pages = [];
        for (let n = 1; n <= f.pages; n += 1) { if (mine !== turn || stopped) return; pages.push({ n, ...await page(file, n, { ask, say: () => {}, scan: false }) }); }
        counts.set(file, maker.count(pages, f.kind));
      } catch { /* The guess from its pages will do. */ }
      if (mine === turn && plan && made && !state.checking) replan();
    }
  }
  const maker = createMaker({ talk, embed: go(mac.embed), page: look, maths, textOf: (q) => questionOf(state.code, q), pagesOn, say });

  // One part of the first pass. Gives whether there is more.
  async function part(code) {
    const { step, mod, setup } = await engine.look(code, SIZES.file);
    files = setup.files;
    if (!step) { tell({ done: true, percent: 100, time: 0, title: '' }); return false; }
    asked = {};
    made = [mod, setup];
    tell({ title: step.title, note: '' });
    replan();
    const { text, also } = await maker.make(step, mod, setup);
    const saved = await engine.save(code, text, SIZES.file, { also, fewer: true });
    if (!saved.ok) throw Object.assign(new Error(saved.problems[0]), { why: 'stuck', problems: saved.problems });
    talk.clear();
    tell({ done: saved.progress.done, ...(saved.progress.done && { percent: 100, time: 0 }) });
    return !saved.progress.done;
  }

  // The words of each page, which questions of words ask for again and again.
  const read = new Map();
  async function pagesOn(ranges) {
    const out = [];
    for (const { file, pages: [from, to] } of ranges) for (let n = from; n <= to; n += 1) {
      const key = `${state.code}/${file}#${n}`;
      if (!read.has(key)) read.set(key, withListings((await look(file, n)).lines));
      out.push(read.get(key));
    }
    return out;
  }
  const wordsOn = async (ranges) => (await pagesOn(ranges)).join('\n\n');

  // One check. Gives whether there is more to check in the module.
  async function check(code) {
    const { mod, setup } = await engine.look(code, SIZES.file);
    files = setup.files;
    const list = unchecked(mod, wanted?.code === code ? wanted.sub : null);
    asked = {};
    plan = { done: {}, left: checkingOf(list) };
    tell({ code, left: list.length, title: '', note: '' });
    if (!list.length) return false;
    estimate();
    const [thing] = list;
    const found = await CHECKS[thing.kind].run(thing, { talk, maths, mod, setup, say, wordsOn, pagesOn, textOf: (file) => textOf(code, file) });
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
      [plan, made] = [null, null];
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
      await begin({ code, checking: false, paused: false, note: 'Starting', done: false, percent: 0, time: null, later: null }, async () => {
        await mac.awake('setup');
        counts.clear();
        read.clear();
        lookAhead(code, turn).catch(() => {});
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
    // The subtopic the student has open is checked next, or the module.
    open(code, sub = null) { wanted = { code, sub }; },
  };
  return runner;
}
