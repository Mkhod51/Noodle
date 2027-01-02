// How long setting up has left, going by how fast this Mac really is. Every kind of thing the free model is asked is timed,
// and what is left to ask is worked out from the files and from what earlier ones turned into.
import { timeLeft } from '../settings.js';
import { pairOf } from './steps.js';

// Seconds on one Mac. Only how they compare matters, until a kind has been timed here.
const USUAL = { page: 35, name: 4, topic: 3, quiz: 16, examples: 10, typed: 8, pick: 4, again: 2, answer: 18, game: 3, check: 8, why: 3, same: 1.5, think: 150 };
const ENOUGH = 3;
// What one question to check, or one subtopic's quiz, takes: three questions, three tries each, and now and then a new one.
const CHECKING = { quiz: { check: 8, quiz: 0.5, why: 3 }, answer: { answer: 1.4, think: 0.15, same: 1.5 } };

// `kept` is what earlier runs found, { kind: [times, seconds] }, and keep(now) saves it.
export function createPace(kept = {}, keep = () => {}) {
  const seen = { ...kept };
  // How this Mac compares with the one above.
  const ratio = () => {
    const all = Object.entries(seen).filter(([k]) => USUAL[k]);
    const [took, usual] = all.reduce(([a, b], [k, [n, s]]) => [a + s, b + n * USUAL[k]], [0, 0]);
    return usual ? took / usual : null;
  };
  // Carrying on after a sum was put right has no time of its own.
  const one = (kind) => (seen[kind]?.[0] >= ENOUGH ? seen[kind][1] / seen[kind][0] : (USUAL[kind] ?? 0) * (ratio() ?? 1));
  return {
    saw(kind, took) {
      if (!USUAL[kind]) return;
      const seconds = Math.max(0.01, took);
      const [n, s] = seen[kind] || [0, 0];
      // The Mac slept, or the student's own question went first.
      if (n >= ENOUGH && seconds > (10 * s) / n) return;
      // Older times fade, so a Mac that is busy or unplugged now shows.
      seen[kind] = n >= 40 ? [n * 0.75 + 1, s * 0.75 + seconds] : [n + 1, s + seconds];
      keep(seen);
    },
    knows: () => Object.values(seen).reduce((n, [times]) => n + times, 0) >= ENOUGH,
    // Seconds for a list of things, { kind: how many }.
    time: (list) => Object.entries(list).reduce((n, [kind, many]) => n + many * one(kind), 0),
  };
}

// What the first pass over a module has done and has left, as { done, left } lists of how many of each kind. `scanned(file)`
// says whether the free model reads the file's pages from pictures. `counted(file)` is what was found in it by looking ahead,
// { parts } in a lecture, { questions, solved } in a sheet and { solved, brief } in its solutions, where the `brief` ones have no working, or nothing.
export function planOf(mod, setup, scanned = () => false, counted = () => null) {
  const [done, left] = [{}, {}];
  const put = (list, kind, n) => { if (n > 0) list[kind] = (list[kind] || 0) + n; };
  const files = Object.entries(setup.files).map(([file, f]) => ({ file, ...f, got: f.read || 0, more: f.pages - (f.read || 0) }));
  const of = (...kinds) => files.filter((f) => kinds.includes(f.kind));
  const subs = mod.topics.filter((t) => !t.basic).flatMap((t) => t.subtopics);
  const questions = mod.topics.flatMap((t) => t.subtopics).flatMap((s) => s.questions);
  const course = of('notes').length ? of('notes') : of('textbook');
  const sheets = of('sheet', 'paper');
  const total = (list, key) => list.reduce((n, f) => n + f[key], 0);

  // Pages in a subtopic, and questions on a page, as they have been so far.
  const perSub = subs.length ? Math.min(25, Math.max(1.5, total(course, 'got') / subs.length)) : 6;
  const perPage = total(sheets, 'got') && questions.length ? questions.length / total(sheets, 'got') : 2;
  for (const f of files.filter((x) => scanned(x.file))) { put(done, 'page', f.got); if (course.includes(f) || sheets.includes(f) || (f.kind === 'solutions' && pairOf(setup, f.file))) put(left, 'page', f.more); }

  const coming = course.reduce((n, f) => n + (f.more / f.pages) * (counted(f.file)?.parts ?? f.pages / perSub), 0);
  put(done, 'name', subs.length); put(done, 'quiz', subs.length * 1.2); put(done, 'topic', course.filter((f) => f.got).length);
  put(left, 'name', coming); put(left, 'quiz', coming * 1.2); put(left, 'topic', course.filter((f) => f.more).length);
  const ready = subs.filter((s) => setup.examples?.[s.id]?.length).length;
  put(done, 'examples', ready);
  if (total(sheets, 'more')) put(left, 'examples', subs.length - ready + coming);

  for (const f of sheets) {
    const mine = questions.filter((q) => q.question[0].file === f.file);
    const ahead = counted(f.file);
    const more = ahead ? (ahead.questions * f.more) / f.pages : f.more * perPage;
    const shown = ahead ? (ahead.solved * f.more) / f.pages : 0;
    const solved = files.find((s) => s.kind === 'solutions' && pairOf(setup, s.file) === f.file);
    for (const [list, n] of [[done, mine.length], [left, more]]) {
      put(list, 'pick', n); put(list, 'again', n);
      if (!scanned(f.file)) put(list, 'typed', n);
      if (f.due) continue;
      if (list === done) put(list, solved ? 'typed' : 'answer', n - mine.filter((q) => q.unanswered).length);
      else {
        const { solved: given = n, brief = 0 } = (solved && counted(solved.file)) || {};
        // Some of them may have no solution there, and those with no working get some.
        const there = solved ? Math.min(n, given || n) : shown;
        put(list, 'typed', there); put(list, 'answer', n - there + Math.min(there, brief) * 1.3);
      }
    }
    if (!f.due) put(left, solved?.more ? 'typed' : 'answer', mine.filter((q) => q.unanswered).length);
  }
  return { done, left };
}

// What is left once some of it has been asked already, which is saved only when the whole part is done.
export function after({ done, left }, asked) {
  const now = { done: { ...done }, left: { ...left } };
  for (const [kind, n] of Object.entries(asked)) {
    // The guess at what is in a file can be too low, and then there is still a little left.
    const less = Math.min(n, (now.left[kind] || 0) * 0.97);
    now.left[kind] = (now.left[kind] || 0) - less;
    now.done[kind] = (now.done[kind] || 0) + n;
  }
  return now;
}

// What checking some quizzes and answers takes, given the list from unchecked().
export function checkingOf(list) {
  const out = {};
  for (const { kind } of list) for (const [k, n] of Object.entries(CHECKING[kind] || {})) out[k] = (out[k] || 0) + n;
  return out;
}

// Time left for something that is counted, such as pages or files. The first is slow to start, so it isn't gone by.
// at(done, total) gives seconds, or null while there is too little to go on.
export function createCount(clock = () => Date.now()) {
  let first = null;
  return (done, total) => {
    if (done >= 1 && !first) first = { done, at: clock() };
    if (!first || done <= first.done) return null;
    const seconds = (clock() - first.at) / 1000;
    return seconds < 1.5 ? null : (seconds / (done - first.done)) * (total - done);
  };
}

// In words. Long times are rounded, so they don't flicker.
export function sayLeft(seconds) {
  if (seconds === null || seconds === undefined) return 'Working out how long this will take';
  if (seconds < 20 * 60) return timeLeft(seconds);
  return timeLeft(Math.round(seconds / 600) * 600);
}
