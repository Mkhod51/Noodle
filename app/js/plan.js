// Today's plan: what to do with the time there is. Pure, so it can be tested without a screen.
// It is worked out from exam dates, what isn't ticked, what was labelled or rated low, and marks lost in past papers. No AI.
import { daysUntil } from './dates.js';
import { LABELS, LEVELS } from './progress.js';

// What there is time to do, in minutes.
export const LEAST = 10;
export const MOST = 480;
// An exam date nobody has set says little, so it counts as being a good while off.
const UNSET = 90;
const SOON = 28;
// Marks lost longer ago than this, or something gone over in the last few days, wait their turn.
const LOST_FOR = 28;
const RESTED = 3;
const KEEP_BEEN = 14;

const five = (n, least, most) => Math.min(most, Math.max(least, Math.round(n / 5) * 5));
const pages = (sub) => sub.notes.reduce((sum, { pages: [from, to] }) => sum + to - from + 1, 0);

// Rough, and only to fit things into the time: reading a subtopic, doing a question, and going over something again.
export const subMinutes = (sub) => five(5 + 2.5 * pages(sub), 15, 45);
export function questionMinutes(q) {
  const marks = [...q.source.matchAll(/(\d+) marks?\b/gi)].reduce((sum, m) => sum + Number(m[1]), 0);
  // 100 marks in three hours is what most papers ask for. Without marks, a taller question is a longer one.
  return five(marks ? marks * 1.8 : 5 + q.question.reduce((sum, p) => sum + p.rect[3] - p.rect[1], 0) / 25, 5, 30);
}
const againMinutes = (sub) => five(subMinutes(sub) / 2, 10, 20);

const keyOf = ({ mod, sub, q }) => `${mod.id}/${q ? q.id : sub.id}`;
const before = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

// What is worth going back to, the most useful first: [{ mod, sub, q, why, minutes, own }].
function goingBack(subjects, progress, results, been, today) {
  const found = new Map();
  const put = (item, weight, days) => {
    const key = keyOf(item);
    if (been[key] && before(been[key], today) < RESTED) return;
    const score = weight + 3 / (1 + days / 14);
    if (!found.has(key) || found.get(key).score < score) found.set(key, { ...item, score, own: true });
  };
  for (const { mod, days } of subjects) {
    const open = mod.subtopics.filter((sub) => !progress.isSkipped(mod, sub));
    const seen = new Set();
    for (const r of results) {
      if (r.mod !== mod.id || before(r.day, today) > LOST_FOR) continue;
      for (const sub of open) for (const q of sub.questions) {
        const m = r.marks[q.id];
        // Only the last time it was tried says anything about now.
        if (!m?.tried || m.got === undefined || seen.has(q.id)) continue;
        seen.add(q.id);
        if (m.got < 0.7 * m.of) put({ mod, sub, q, why: `you got ${m.got} of ${m.of}`, minutes: questionMinutes(q) }, 4 - (2 * m.got) / m.of, days);
      }
    }
    for (const sub of open) {
      for (const q of sub.questions) {
        const label = progress.label(mod, q);
        if (label) put({ mod, sub, q, why: LABELS.find((l) => l.id === label).name.toLowerCase(), minutes: questionMinutes(q) }, label === 'shaky' ? 4 : 3, days);
      }
      const level = progress.confidence(mod, sub);
      // One you haven't finished yet comes up as something new instead.
      if ((level === 1 || level === 2) && progress.isDone(mod, sub)) put({ mod, sub, why: `you rated it ${LEVELS[level - 1].toLowerCase()}`, minutes: againMinutes(sub) }, level === 1 ? 4 : 3, days);
    }
  }
  return [...found.values()].sort((a, b) => b.score - a.score);
}

// `results` are the past papers that were sat, newest first, and `been` is { key: day } for what a plan had you go over before.
// Gives [{ mod, sub, q, why, minutes, own, part }]. `own` ones have their own tick, as doing them again changes nothing else.
export function makePlan({ modules, progress, minutes, results = [], been = {}, today }) {
  const now = new Date(`${today}T12:00`);
  const subjects = modules.map((mod) => {
    const exam = progress.exam(mod);
    const days = daysUntil(exam.date, now);
    return { mod, set: !exam.placeholder, days: exam.placeholder ? Math.max(UNSET, days || 0) : days };
  }).filter((s) => s.days >= 0);
  const plan = [];
  const has = new Set();
  let left = minutes;
  const add = (item) => { has.add(keyOf(item)); plan.push(item); left -= item.minutes; };

  // ---------- Going back over things, for about a third of the time ----------
  const back = goingBack(subjects, progress, results, been, today).map(({ score, ...item }) => item);
  const share = Math.max(10, minutes / 3);
  for (const item of back) if (minutes - left + item.minutes <= share) add(item);

  // ---------- Something new, from the exam with the most left for the days there are ----------
  const need = ({ mod, days }) => {
    const open = mod.subtopics.filter((s) => !s.optional && !progress.isDone(mod, s) && !progress.isSkipped(mod, s)).length;
    return (open + 1) / (days + 3);
  };
  const turns = subjects.map((s) => ({ ...s, need: need(s), had: 0 }));
  const why = ({ set, days }, text) => (set && days <= SOON ? (days === 0 ? 'exam today' : `exam in ${days} day${days === 1 ? '' : 's'}`) : text);
  const undone = (mod, sub) => sub.questions.filter((q) => !progress.isAnswered(mod, q) && !has.has(`${mod.id}/${q.id}`));
  // The next thing in a module: questions left in what was ticked, then the next subtopic, then a question from it.
  const nextIn = (s) => {
    const { mod } = s;
    const begun = mod.subtopics.filter((sub) => has.has(`${mod.id}/${sub.id}`) && !progress.isDone(mod, sub));
    const fresh = mod.subtopics.find((sub) => !sub.optional && !progress.isDone(mod, sub) && !progress.isSkipped(mod, sub) && !has.has(`${mod.id}/${sub.id}`));
    const ticked = mod.subtopics.filter((sub) => progress.isDone(mod, sub) && !progress.isSkipped(mod, sub));
    const question = (subs, text) => { for (const sub of subs) { const [q] = undone(mod, sub); if (q) return { mod, sub, q, why: why(s, text), minutes: questionMinutes(q) }; } return null; };
    const after = plan.findLast((x) => !x.own && x.mod === mod && !x.q);
    const own = after && plan.at(-1) === after && question([after.sub], 'straight after reading it');
    return own || (fresh && { mod, sub: fresh, why: why(s, fresh === progress.next(mod) ? 'next in the module' : 'after that'), minutes: subMinutes(fresh) }) || question([...begun, ...ticked], 'not done yet');
  };
  while (left >= 5 && turns.length) {
    const last = plan.at(-1);
    // A question follows its subtopic before moving on.
    turns.sort((a, b) => b.need / (1 + b.had) - a.need / (1 + a.had));
    const pick = (last && !last.own && !last.q && turns.find((t) => t.mod === last.mod && undone(t.mod, last.sub).length)) || turns[0];
    const item = nextIn(pick);
    if (!item) { turns.splice(turns.indexOf(pick), 1); continue; }
    // The guesses are rough, so one that nearly fits is made to.
    if (left >= 0.7 * item.minutes) item.minutes = Math.min(left, item.minutes);
    if (item.minutes <= left) { pick.had += item.q ? 0.5 : 1; add(item); continue; }
    // A subtopic that is too long is worth starting. Starting one isn't finishing it, so it gets a tick of its own.
    if (!item.q && left >= LEAST) { add({ ...item, minutes: left, part: true, own: true }); break; }
    turns.splice(turns.indexOf(pick), 1);
  }
  // With nothing new to do, the rest of the time goes on more of what was shaky.
  for (const item of back) if (!has.has(keyOf(item)) && item.minutes <= left) add(item);
  return plan;
}

// ---------- Keeping it ----------
// Kept as { day, minutes, items: [{ mod, sub, q, why, minutes, own, part, ticked }], been }, with ids instead of the things themselves.
export const pack = (plan) => plan.map(({ mod, sub, q, ...rest }) => ({ ...rest, mod: mod.id, sub: sub.id, ...(q && { q: q.id }) }));

// The saved plan with the things it is about. What isn't in Noodle any more is left out.
export function unpack(saved, modules, progress) {
  return (saved?.items || []).flatMap((item, at) => {
    const mod = modules.find((m) => m.id === item.mod);
    const sub = mod?.subtopics.find((s) => s.id === item.sub);
    const q = item.q && sub?.questions.find((x) => x.id === item.q);
    if (!sub || (item.q && !q)) return [];
    return [{ ...item, at, mod, sub, q: q || null, done: item.own ? !!item.ticked : q ? progress.isAnswered(mod, q) : progress.isDone(mod, sub) }];
  });
}

// What was gone over lately, with what today's plan had ticked added to it.
export function beenOver(saved, today) {
  const been = { ...saved?.been };
  for (const item of saved?.items || []) if (item.own && item.ticked && !item.part) been[`${item.mod}/${item.q || item.sub}`] = saved.day;
  return Object.fromEntries(Object.entries(been).filter(([, day]) => before(day, today) < KEEP_BEEN));
}
