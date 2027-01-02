// Sitting a past paper: the clock, the working handed in, the marking and the results that are kept. No screen in here.
// What is kept in the student's file is the clock and the marks. Working is only ever in memory, like everything else that is scanned.
import { isoDay } from './dates.js';
import { askMark, readMark } from './marking.js';

const MOST = 40;
// Longer than this between two looks at the clock means the Mac was asleep, and that isn't time spent on the paper.
const ASLEEP = 120;
// How often the clock is saved while it runs, in seconds.
const KEEP = 20;

// `ask(body)` gives back { done, stop }, and done says { ok, why, text }. `textOf(mod, q)` gives { question, official, answer }.
export function createExams({ saved, ask, textOf, now = () => new Date() }) {
  const watchers = new Set();
  const tell = () => watchers.forEach((fn) => fn());
  const working = new Map();
  const results = () => saved.get('results') || [];
  // Which result is being marked, what went wrong if it stopped, and what was handed in for it until Noodle closes.
  let job = null;
  let trouble = null;
  const handed = new Map();
  // The sitting as it is this second, and when it was last looked at and saved.
  let live = saved.get('exam') || null;
  let seen = null;
  let kept = 0;
  const keep = () => { kept = live?.used || 0; saved.set('exam', live); };

  const edit = (id, change) => { saved.set('results', results().map((r) => (r.id === id ? change(structuredClone(r)) : r))); tell(); };

  const exams = {
    watch(fn) { watchers.add(fn); return () => watchers.delete(fn); },

    // ---------- The one being sat ----------
    // { mod, file, name, minutes, used }, with `used` in seconds, or null.
    sitting: () => live,
    begin(mod, { file, name }, minutes) {
      working.clear();
      seen = null;
      live = { mod: mod.id, file, name, minutes, used: 0 };
      keep();
    },
    drop() { working.clear(); live = null; keep(); },
    // Call it about once a second while the questions are on screen, and stop() when they aren't.
    tick(at = now().getTime()) {
      if (!live) return;
      const gone = seen === null ? 0 : (at - seen) / 1000;
      seen = at;
      if (gone > 0 && gone < ASLEEP) live = { ...live, used: live.used + gone };
      if (live.used - kept >= KEEP) keep();
    },
    stop() { if (seen !== null) { exams.tick(); keep(); } seen = null; },

    // What was written for each question, by its number: { text, scans }.
    working(number) {
      if (!working.has(number)) working.set(number, { text: '', scans: [] });
      return working.get(number);
    },

    // ---------- Marking ----------
    // Hands the paper in and gives the id of its result. Nothing is marked yet.
    handIn(questions, answer) {
      const { mod, file, name, minutes, used } = live;
      const id = `${now().getTime()}`;
      const marks = {};
      const texts = new Map();
      for (const n of questions) {
        const text = exams.working(n.number ?? n.name).text.trim();
        for (const p of n.parts) {
          texts.set(p.q.id, text);
          marks[p.q.id] = text ? { of: p.of, tried: true } : { of: p.of, got: 0, tried: false };
        }
      }
      handed.set(id, texts);
      saved.set('results', [{ id, mod, file, name, day: isoDay(now()), minutes, used: Math.round(used), answer, marks }, ...results()].slice(0, MOST));
      exams.drop();
      tell();
      return id;
    },
    marking: (id) => job?.id === id,
    trouble: (id) => (trouble?.id === id ? trouble.why : null),
    // Whether what was handed in is still here to mark.
    canMark: (id) => handed.has(id),
    async mark(id, mod, questions) {
      if (job?.id === id || !handed.has(id)) return;
      // One at a time. The newest paper goes first, and the other can be carried on with from its own screen.
      while (job) { exams.stopMarking(); await job.over; }
      let over;
      const mine = job = { id, stopped: false, running: null, over: new Promise((done) => { over = done; }) };
      trouble = null;
      tell();
      const texts = handed.get(id);
      const left = questions.flatMap((n) => n.parts.map((p) => ({ ...p, whole: n.parts.length === 1 }))).filter((p) => texts.get(p.q.id) && exams.result(id)?.marks[p.q.id]?.got === undefined);
      try {
        for (const { q, only, of, whole } of left) {
          const about = await textOf(mod, q);
          // With nothing to mark against, the small model guesses. The student can tell from the paper.
          if (!about.official && !about.answer) { edit(id, (r) => { r.marks[q.id].why = ''; r.marks[q.id].unsure = true; return r; }); continue; }
          let got = null;
          for (const seed of [undefined, 7]) {
            if (mine.stopped) break;
            mine.running = ask(askMark({ ...about, working: texts.get(q.id), of, only: whole ? '' : only, seed }));
            const said = await mine.running.done;
            if (mine.stopped) break;
            // One that is too long to read, or that rambled, is only one question. Anything else would happen to the next one too.
            if (!said.ok && !['long', 'full', 'cut'].includes(said.why)) { trouble = { id, why: said.why }; return; }
            got = readMark(said.text || '', of);
            if (got) break;
          }
          if (mine.stopped) return;
          edit(id, (r) => {
            // The student may have put their own marks in meanwhile.
            if (r.marks[q.id].got === undefined) Object.assign(r.marks[q.id], got || { unsure: true });
            return r;
          });
        }
      } catch { trouble = { id, why: 'other' }; } finally { job = null; over(); tell(); }
    },
    stopMarking() { if (job) { job.stopped = true; job.running?.stop(); } },

    // ---------- Results ----------
    results: (mod) => results().filter((r) => r.mod === mod.id),
    result: (id) => results().find((r) => r.id === id) || null,
    // The student knows better.
    setMark(id, q, got) { edit(id, (r) => { const m = r.marks[q.id]; Object.assign(m, { got: Math.min(m.of, Math.max(0, got)), mine: true }); delete m.unsure; return r; }); },
    remove(id) { if (job?.id === id) exams.stopMarking(); handed.delete(id); saved.set('results', results().filter((r) => r.id !== id)); tell(); },
  };
  return exams;
}

// 5400 as 1:30:00, and time over the end with a plus.
export function clock(seconds) {
  const s = Math.abs(Math.round(seconds));
  const two = (n) => String(n).padStart(2, '0');
  return `${seconds < -0.5 ? '+' : ''}${s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}` : Math.floor(s / 60)}:${two(s % 60)}`;
}

// 105 as "1 hour 45 minutes".
export function span(minutes) {
  const [h, m] = [Math.floor(minutes / 60), Math.round(minutes) % 60];
  const some = (n, word) => n && `${n} ${word}${n === 1 ? '' : 's'}`;
  return [some(h, 'hour'), some(m, 'minute')].filter(Boolean).join(' ') || 'under a minute';
}
