// Picks things to go back to. Pure, so it can be tested without a screen.
import { LABELS, LEVELS } from './progress.js';

// Questions you labelled, shaky ones first, then subtopics you rated 1 or 2, weakest first, then ticked ones that still have questions to do.
// Skipped ones stay out until you unskip them.
export function revisit(modules, progress) {
  const open = modules.flatMap((mod) => mod.subtopics.filter((sub) => !progress.isSkipped(mod, sub)).map((sub) => ({ mod, sub })));
  const labelled = LABELS.flatMap(({ id, name }) => open.flatMap(({ mod, sub }) => sub.questions
    .filter((q) => progress.label(mod, q) === id).map((q) => ({ mod, sub, q, why: name }))));
  const all = open.map(({ mod, sub }) => {
    const { done, total } = progress.questions(mod, [sub]);
    return { mod, sub, level: progress.confidence(mod, sub), left: total - done, done: progress.isDone(mod, sub) };
  });
  const weak = all.filter((x) => x.level === 1 || x.level === 2).sort((a, b) => a.level - b.level);
  const unfinished = all.filter((x) => !weak.includes(x) && x.done && x.left > 0);
  return [...labelled, ...[...weak, ...unfinished].map(({ mod, sub, level, left }) => ({
    mod, sub, why: level === 1 || level === 2 ? LEVELS[level - 1] : `${left} question${left === 1 ? '' : 's'} left`,
  }))];
}

const TALLEST = 320;
const height = (q) => q.question.reduce((sum, part) => sum + part.rect[3] - part.rect[1], 0);

function scramble(text) {
  let n = 2166136261;
  for (const c of text) n = Math.imul(n ^ c.charCodeAt(0), 16777619);
  return (n ^ (n >>> 13)) >>> 0;
}

// One question a day from the subtopics you have ticked. `saved` is today's, so it stays put until tomorrow.
// Ones you haven't done come first, and short ones are preferred because it sits on the main menu.
export function questionOfTheDay(modules, progress, saved, today) {
  const all = modules.flatMap((mod) => mod.subtopics.flatMap((sub) => sub.questions.map((q) => ({ mod, sub, q }))));
  const kept = saved?.day === today && all.find((x) => x.mod.id === saved.mod && x.q.id === saved.q);
  if (kept) return kept;
  let pool = all.filter((x) => progress.isDone(x.mod, x.sub));
  for (const better of [(x) => !progress.isAnswered(x.mod, x.q), (x) => height(x.q) <= TALLEST]) {
    const fewer = pool.filter(better);
    if (fewer.length) pool = fewer;
  }
  return pool.length ? pool[scramble(today) % pool.length] : null;
}

// How fast to go to tick every subtopic by the exam. Null when there is nothing to say.
export function pace(left, days) {
  if (days <= 0) return null;
  if (left === 0) return 'Every subtopic ticked';
  const each = days < 14 ? [Math.ceil(left / days), 'day'] : [Math.ceil(left / (days / 7)), 'week'];
  return `${left} subtopic${left === 1 ? '' : 's'} left, about ${each[0]} a ${each[1]}`;
}
