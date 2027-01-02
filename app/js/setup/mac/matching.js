// Decides which subtopic each question on a sheet belongs under, by weighing up several clues that go wrong in
// different ways: what the matching model says, the words they share, what the free model picks from the whole list,
// and where the rest of the sheet went. Plain sums, no AI in here.
export const LOOKING = 'Instruct: Given an exam question, retrieve the course subtopic whose method it tests\nQuery:';
export const SURE = 0.7;
// How much each clue counts. Found by trying them on two modules, each with the other's settings.
const WEIGHTS = { about: 0.9, examples: 1.2, words: 0.4, first: 1.4, second: 1 };
const LOOK = 0.3;

const sum = (list) => list.reduce((a, b) => a + b, 0);
const level = (list) => { const m = sum(list) / list.length; const spread = Math.sqrt(sum(list.map((x) => (x - m) ** 2)) / list.length) || 1; return list.map((x) => (x - m) / spread); };
export const chances = (list, by = 1) => { const top = Math.max(...list); const e = list.map((x) => Math.exp((x - top) * by)); const all = sum(e); return e.map((x) => x / all); };
export const alike = (a, b) => { let [ab, aa, bb] = [0, 0, 0]; for (let i = 0; i < a.length; i += 1) { ab += a[i] * b[i]; aa += a[i] * a[i]; bb += b[i] * b[i]; } return ab / (Math.sqrt(aa * bb) || 1); };
export const best = (list, n = 1) => list.map((x, i) => i).sort((a, b) => list[b] - list[a]).slice(0, n);

const words = (text) => (text.toLowerCase().match(/[a-z]{2,}/g) || []).map((w) => w.replace(/(ies|ing|ed|es|s)$/, ''));

// How many telling words a question shares with each subtopic (BM25).
export function shared(question, docs) {
  const all = docs.map((d) => { const n = new Map(); for (const w of words(d)) n.set(w, (n.get(w) || 0) + 1); return n; });
  const long = all.map((d) => sum([...d.values()]));
  const usual = sum(long) / long.length || 1;
  return all.map((d, k) => sum([...new Set(words(question))].filter((w) => d.has(w)).map((w) => {
    const has = all.filter((x) => x.has(w)).length;
    const n = d.get(w);
    return (Math.log(1 + (all.length - has + 0.5) / (has + 0.5)) * n * 2.2) / (n + 1.2 * (0.5 + (0.5 * long[k]) / usual));
  })));
}

// One question's score for each subtopic. `about` and `examples` are how alike it is to the subtopic and to the
// closest of its example questions. `picks` are the places of the free model's first and second choice.
export function weigh({ about, examples, words: w, picks = [] }) {
  const [a, e, l] = [about, examples, w].map(level);
  return a.map((x, k) => WEIGHTS.about * x + WEIGHTS.examples * e[k] + WEIGHTS.words * l[k] + (picks[0] === k ? WEIGHTS.first : 0) + (picks[1] === k && picks[0] !== k ? WEIGHTS.second : 0));
}

// How far through the module a sheet is, from 0 to 1, going by the others with the same name and another number. Sheets that
// are named differently, or only a few of them, say nothing about it: null.
export function placeIn(name, names) {
  const series = (n) => n.toLowerCase().replace(/\d+/g, '').replace(/\W+/g, ' ').trim();
  const list = names.filter((n) => /\d/.test(n) && series(n) === series(name)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  return list.length >= 4 && list.includes(name) ? (list.indexOf(name) + 0.5) / list.length : null;
}

// Lets the questions on one sheet help each other, because a sheet is usually about one or two topics.
// `topics[k]` is which topic subtopic k is in, counting from 0. `position` is how far through the module the sheet is,
// from 0 to 1, or null when that says nothing. `alone` is for exams, which cover everything.
export function together(rows, topics, { position = null, alone = false } = {}) {
  const count = Math.max(...topics) + 1;
  // With only a few subtopics, levelling would make any lead look like a clear one.
  const start = rows.map((r) => chances(r.length < 8 ? r : level(r), 2));
  const base = start.map((r) => r.map((p) => Math.log(p + 1e-9)));
  if (alone) return base;
  let now = start;
  for (let round = 0; round < 3; round += 1) {
    const byTopic = now.map((r) => { const v = Array(count).fill(0); r.forEach((p, k) => { v[topics[k]] += p; }); return v; });
    now = base.map((r, i) => {
      const near = rows.map((_, j) => (j === i ? 0 : Math.exp(-Math.abs(j - i) / 6)));
      const all = sum(near) || 1;
      // One or two others say less about the sheet than ten do.
      const trust = (0.95 * all) / (all + 0.7);
      const usual = Array.from({ length: count }, (_, t) => (1 - trust) / count + trust * sum(near.map((n, j) => (n / all) * byTopic[j][t])));
      return chances(r.map((v, k) => v + 0.6 * Math.log(usual[topics[k]]) - (position === null ? 0 : (((topics[k] + 0.5) / count - position) ** 2 / (2 * 0.12 ** 2)) * 0.25)));
    });
  }
  return now.map((r) => r.map((p) => Math.log(p + 1e-12)));
}

// Adds what the free model said when it looked again at the best few. `letters` is { A: -0.1, ... } for the
// subtopics in `order`, and a letter it never thought of counts as very unlikely.
export function lookAgain(row, order, letters) {
  const said = order.map((_, i) => letters['ABCDEFGH'[i]] ?? -12);
  const all = Math.log(sum(said.map(Math.exp)));
  const out = [...row];
  order.forEach((k, i) => { out[k] += LOOK * (Math.max(said[i] - all, -6) + 6); });
  return out;
}

// Where a question goes: the best subtopic, whether that is sure enough to leave alone, and the three to offer if not.
export function decide(row) {
  const p = chances(row);
  const [top, ...rest] = best(p, 3);
  return { top, sure: p[top] >= SURE, choices: [top, ...rest], chance: p[top] };
}
