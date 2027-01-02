// The second pass over a module, after it can already be used: what the free model wrote is checked, one thing at a time,
// and put right where it was wrong. Until then it carries `unchecked` in module.json, and the student sees that.
//
// To add or change a check, change CHECKS. Each has `left(sub)`, the things in a subtopic it still has to look at, and
// `run(thing, tools)`, which gives { change(now), gone, fixed }: how to save what it found, which quiz questions went, and
// whether an answer changed.
import { parseQuestion } from '../../markdown.js';
import { parseQuiz } from '../../quiz.js';
import { missingParts, partsOf, slips, workOut } from './answering.js';
import { courseOn, notesOn, plainly, quotesPages } from './course.js';
import { wantsCode, withItsCode } from './listings.js';
import * as w from './writing.js';

const ROUNDS = 3;
// The tries each quiz question has to pass. On 162 questions marked by hand, three catch 37 of the 44 bad ones and lose 8 of
// the 118 good ones, and a good one lost is only written again. With quizFault() they catch 41 and lose 16.
const TRIES = [undefined, 1, 2];
const subsOf = (mod) => mod.topics.flatMap((t) => t.subtopics);
const place = (mod, id) => subsOf(mod).find((s) => s.id === id);
const shapeOf = (q) => ({ ask: q.ask, right: q.choices.find((c) => c.right)?.text || '', wrong: q.choices.filter((c) => !c.right).map((c) => c.text), why: q.why });

// Whether every fresh try, which can't see the answer, picks the right choice and no other. `q` is { ask, right, wrong, why },
// and `pages` what the course says, for a question of words. `working` is how the last try got there, to explain the answer from.
export async function tryQuestion(q, { talk, maths, pages = '' }) {
  if (w.quizFault(q, maths)) return { ok: false, working: '' };
  let working = '';
  for (const seed of TRIES) {
    const said = await talk.reply(w.askCheck(q, seed, pages));
    if (!said.ok || !w.passes(q, said.text, seed)) return { ok: false, working: '' };
    if (!pages) working = said.text;
  }
  return { ok: true, working };
}

// New questions take the place of those that go, and have to pass too.
const quiz = {
  left: (sub) => (sub.unchecked ? [{ kind: 'quiz', sub }] : []),
  async run({ sub }, { talk, maths, textOf, wordsOn, pagesOn, mod, say }) {
    say(`Checking the quiz on ${sub.name}`);
    const file = `quiz/${sub.id}.md`;
    const was = parseQuiz(await textOf(file)).map(shapeOf);
    const old = was.some((q) => wantsCode(q.ask)) ? await wordsOn(sub.notes).then((pages) => was.map((q) => withItsCode(q, pages))) : was;
    const beside = (q) => courseOn([q.ask, q.right, ...q.wrong].join('\n'), sub, pagesOn);
    const working = new Map();
    const passes = async (q) => {
      const got = await tryQuestion(q, { talk, maths, pages: await beside(q) });
      working.set(q, got.working);
      return got.ok;
    };
    const good = [];
    const gone = [];
    for (const q of old) {
      // One that asks the same again isn't wrong, so the student isn't told.
      if (good.some((x) => w.sameIdea(x, q))) continue;
      if (await passes(q)) good.push(q); else gone.push(q.ask);
    }
    const had = [...old];
    const pages = good.length < 3 ? await wordsOn(sub.notes) : '';
    for (let round = 1; pages && round <= ROUNDS && good.length < 3; round += 1) {
      say(`Writing another quiz question on ${sub.name}`);
      const got = await talk.shaped(w.askQuiz({ ...sub, pages, had, seed: 20 + round }));
      for (const q of (got || []).map((x) => withItsCode(w.tidyQuiz(x), pages))) {
        had.push(q);
        if (good.length < 3 && !good.some((x) => w.sameIdea(x, q)) && await passes(q)) good.push(q);
      }
    }
    say(`Explaining the answers in the quiz on ${sub.name}`);
    for (const q of good) {
      const said = await talk.written(w.askWhy(q, await beside(q), working.get(q)), '', (why) => w.repeats(q, why) || w.quizFault({ ...q, why }, maths));
      q.why = said ? w.tidyQuiz({ ...q, why: plainly(said) }).why : w.onlyRight(q);
    }
    return {
      gone,
      change(now) {
        const there = place(now.mod, sub.id);
        if (!there) return;
        delete there.unchecked;
        // An empty file is read as a subtopic without a quiz.
        now.texts[file] = good.length ? `${w.quizText(good)}\n` : '\n';
        if (!good.length) now.setup.checks = [...(now.setup.checks || []), { where: mod.code, text: `No quiz question on ${sub.name} passed its check, so it has no quiz.` }];
      },
    };
  },
};

// A question that leans on an earlier one gets what that came to as well, once that has passed its own check.
async function knownBefore(before, q, { mod, setup, textOf }) {
  if (!before) return '';
  const doubted = new Set((setup.checks || []).map((c) => c.where));
  const earlier = [];
  for (const x of subsOf(mod).flatMap((s) => s.questions)) {
    if (x.id === q.id || x.unchecked || x.unanswered || doubted.has(x.source) || x.question[0].file !== q.question[0].file) continue;
    const { question, answer: text } = parseQuestion(await textOf(`questions/${x.id}.md`));
    earlier.push({ text: question, final: w.finalShown(text || '') });
  }
  return w.withAnswers(before, earlier);
}

// A worked answer is worked out again until two tries come to the same: first with what the notes say about it, as a wrong
// definition comes back every time, then without, and last with a long think first, which is slow. On 60 maths questions with known
// answers, tries of different kinds like these agreed on 56 and were wrong on one.
// `ask` is { question, intro, before, name, pages, notes }, as for workOut(), and `first` the answer there is already, if any.
// Gives { text, agreed, wrong }: text is '' when no two agreed, and `wrong` is set when it wasn't the first that came out right.
export async function settleAnswer(ask, { talk, maths, say = () => {}, source = 'the question' }, first = '') {
  const { question, pages = '', notes = '' } = ask;
  const again = (seed, more) => workOut({ reply: talk.reply, maths }, { ...ask, notes: '', ...more }, seed);
  const same = async (a, b) => {
    if (!a.final || !b.final) return false;
    const number = w.sameFinal(a.final, b.final);
    if (number !== null) return number;
    const { letters = {} } = await talk.reply(w.askSame(question, a.final, b.final));
    return (letters.Yes ?? -20) > (letters.No ?? -20);
  };
  const tries = [first ? { text: first, final: w.finalShown(first), slip: slips(first, ask) } : await again(undefined, {})];
  const think = [31, { notes, think: true }];
  const ways = [[7, { notes }], [23, {}], think];
  // Two proofs both end in what was to be proved, so agreeing says little. A long think writes a better one.
  const proof = (!pages && w.PROOF.test(question)) || w.EXAMPLE.test(question);
  let use = -1;
  let as = -1;
  for (const [seed, more] of proof ? [think, ...ways.slice(0, 2)] : ways) {
    if (use >= 0) break;
    if (more.think) say(`Thinking hard about the answer to ${source}`);
    const got = await again(seed, more);
    tries.push(got);
    for (let i = 0; i < tries.length - 1 && as < 0; i += 1) if (await same(tries[i], got)) as = i;
    // They end in the same place, but the earlier one has a sum in it that doesn't come out, or a year from nowhere.
    if (as >= 0) use = (proof && more.think) || (tries[as].slip && !got.slip) ? tries.length - 1 : as;
  }
  if (use < 0) return { text: '', agreed: false, wrong: false };
  let { text } = tries[use];
  // Right, but long or with its wrong turns still in it: written again more cleanly, and kept when it ends in the same place.
  if (w.muses(text) || quotesPages(text) || text.length > 2500) {
    say(`Tidying the answer to ${source}`);
    const got = await talk.reply(w.askTidy({ question, answer: text, pages }));
    const clean = got.ok ? w.safe(w.shown(pages ? plainly(got.text) : got.text, question)) : '';
    if (clean && !w.muses(clean) && !quotesPages(clean) && !maths(clean).length && !missingParts(clean, partsOf(question)).length && await same(tries[use], { final: w.finalOf(got.text) })) text = clean;
  }
  return { text, agreed: true, wrong: as > 0 };
}

// If no two tries agree, the student is told.
const answer = {
  left: (sub) => sub.questions.filter((q) => q.unchecked).map((q) => ({ kind: 'answer', sub, q })),
  async run({ sub, q }, { talk, maths, textOf, pagesOn, mod, setup, say }) {
    say(`Checking the answer to ${q.source}`);
    const file = `questions/${q.id}.md`;
    const { question, answer: first } = parseQuestion(await textOf(file));
    const pages = await courseOn(question, sub, pagesOn, mod);
    const ask = {
      question, pages, name: sub.name,
      intro: setup.intros?.[q.question[0].file] || '',
      before: await knownBefore(setup.before?.[q.id] || '', q, { mod, setup, textOf }),
      notes: pages ? '' : await notesOn(question, sub, pagesOn),
    };
    const { text, agreed, wrong } = await settleAnswer(ask, { talk, maths, say, source: q.source }, first);
    return {
      fixed: wrong,
      change(now) {
        const there = subsOf(now.mod).flatMap((s) => s.questions).find((x) => x.id === q.id);
        if (!there) return;
        delete there.unchecked;
        if (text && text !== first) now.texts[file] = { answer: text };
        if (!agreed) now.setup.checks = [...(now.setup.checks || []), { where: q.source, text: 'No two tries at its answer agreed, so it may be wrong.' }];
      },
    };
  },
};

export const CHECKS = { quiz, answer };

// Everything in a module that is still to be checked, with the subtopic the student opened last first.
export function unchecked(mod, first = null) {
  const subs = mod.topics.filter((t) => !t.basic).flatMap((t) => t.subtopics);
  return [...subs.filter((s) => s.id === first), ...subs.filter((s) => s.id !== first)].flatMap((sub) => Object.values(CHECKS).flatMap((c) => c.left(sub)));
}
