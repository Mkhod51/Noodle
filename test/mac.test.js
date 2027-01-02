// Setting up a module with the models on this Mac. Every course file in here is made up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mathsProblems, parseQuestion } from '../app/js/markdown.js';
import { parseQuiz } from '../app/js/quiz.js';
import { addFiles, emptySetup } from '../app/js/setup/steps.js';
import { createEngine } from '../app/js/setup/engine.js';
import { inColumns } from '../app/js/setup/lines.js';
import { asRanges, assessedPart, chapters, findQuestions, findSolutions, headings, nameFrom, sections, titleFrom } from '../app/js/setup/mac/reading.js';
import { alike, decide, lookAgain, placeIn, shared, together, weigh } from '../app/js/setup/mac/matching.js';
import { missingParts, partsOf, workOut } from '../app/js/setup/mac/answering.js';
import { askAnswer, askCheck, finalOf, flat, invents, isPlain, leansOn, withAnswers, level, mended, muses, onlyRight, passes, quizFault, safe, repeats, sameIdea, sameFinal, shown, tidyQuiz } from '../app/js/setup/mac/writing.js';
import { choose } from '../app/js/setup/mac/maker.js';
import { unchecked } from '../app/js/setup/mac/checks.js';
import { createMacRunner } from '../app/js/setup/mac/runner.js';

// A line is its text, with "# " for a big heading and "* " for a bold one.
const made = (pages, [width, height] = [600, 800]) => pages.map((lines, k) => ({ n: k + 1, width, height, lines: lines.map((t, i) => {
  const size = t.startsWith('# ') ? 20 : t.startsWith('## ') ? 13 : 10;
  return { text: t.replace(/^(?:##?|\*) /, ''), rect: [t.startsWith('   ') ? 90 : 50, 50 + i * 30, 400, 50 + i * 30 + size * 1.3], size, ...(t.startsWith('* ') && { bold: true }) };
}) }));
const spans = (list) => list.map((s) => `${s.from}-${s.to}${s.skip ? ' skip' : ''}${s.practice ? ' practice' : ''}`);

test('notes are split at their headings, without the contents and the exercises', () => {
  const text = 'Some words about it that go on for a while and end with a full stop.';
  const pages = made([
    ['# Everything about tea', '# Contents', '1 Leaves', '2 Water'],
    ['# 1 Leaves', '* 1.1 Picking', text, text], [`Leaves. ${text}`, '* 1.2 Drying', text], [`Dry ones. ${text}`],
    ['# 2 Water', '* 2.1 Boiling', text], [`Water. ${text}`, '* 2.2 Cooling', text], ['# Exercises', '1. Boil some.', '2. Cool it.'],
  ]);
  assert.deepEqual(spans(sections(pages)), ['1-1 skip', '2-3', '3-4', '5-6', '6-6', '7-7 practice']);
  assert.ok(headings(pages).some((h) => h.text === '1.2 Drying' && h.level === 2));
  const long = made(Array.from({ length: 15 }, (_, i) => (i % 5 ? [`${'abcde'[i % 5].repeat(i)} ${text}`] : [`# ${i / 5 + 1} Part ${'ABC'[i / 5]}`, text])));
  assert.deepEqual(chapters(long).map((c) => c.page), [1, 6, 11]);
  assert.deepEqual(chapters(pages), []);
  // A long run with no headings is cut into even pieces.
  assert.deepEqual(spans(sections(made(Array.from({ length: 20 }, (_, i) => [`${'x'.repeat(i)} ${text}`])))), ['1-7', '8-14', '15-20']);
});

test('slides are split where the title slides are, and a slide that builds up is one slide', () => {
  const body = ['   First point about it that is long', '   Second point about it that is long', '   Third point about it that is long', '   Fourth point about it'];
  const talk = (name) => [[`# ${name}`], ...[1, 2, 3, 4].map((n) => [`# ${name} in detail`, ...body.slice(0, n)]), [`# ${name} by hand`, ...body], [`# ${name} by hand`, ...body.slice(1), 'More']];
  const pages = made([['# Week 1'], ...talk('Kettles'), ...talk('Teapots')], [800, 450]);
  assert.deepEqual(spans(sections(pages)), ['1-8', '9-15']);
});

test('a slide with only a picture stays with the slides around it', () => {
  const body = ['   First point about it that is long', '   Second point about it that is long'];
  const talk = (name) => [[`# ${name}`], ...['in detail', 'by hand', 'by machine'].map((how) => [`# ${name} ${how}`, ...body, how])];
  const pages = made([['# Week 1'], ...talk('Kettles'), [], ...talk('Kettles').slice(1), ...talk('Teapots')], [800, 450]);
  const all = sections(pages);
  assert.ok(!all.some((s) => s.skip && s.from <= 6 && s.to >= 6), spans(all).join());
  assert.ok(!all.some((s) => s.from === 6 || s.from === 7), spans(all).join());
});

test('a list of the lecture’s parts on every slide is not taken for its title', () => {
  const pages = made(Array.from({ length: 12 }, (_, i) => ['* All about kettles and teapots', `# ${i < 6 ? 'Kettles' : 'Teapots'} number ${'abcdefghijkl'[i]}`, '   A point about it that is long']), [800, 450]);
  for (const p of pages) for (const l of p.lines) { l.rect[1] += 150; l.rect[3] += 150; }
  assert.ok(headings(pages).every((h) => /number/.test(h.text)), headings(pages).map((h) => h.text).join());
});

test('slides are split where what they are about changes, going by the matching model', () => {
  const pages = made(Array.from({ length: 16 }, (_, i) => [`# Slide ${'abcdefghijklmnop'[i]}`, `   A point about ${'abcdefghijklmnop'[i].repeat(5)} that is long`]), [800, 450]);
  const at = (cut) => sections(pages, pages.map((p) => (p.n < cut ? [1, 0] : [0.6, 0.8]))).map((s) => s.from);
  assert.deepEqual([at(7), at(10)], [[1, 7], [1, 10]]);
});

test('only a real page of contents is left out, and a title slide with a lot on it stays with the next ones', () => {
  const text = 'Some words about it that go on for a while and end with a full stop.';
  const skipped = (...page) => spans(sections(made([['# Tea', text], page, ['# 1 Leaves', text], [`Green ${text}`]]))).includes('2-2 skip');
  assert.ok(skipped('1 Leaves 3', '1.1 Picking 3', '1.2 Drying 5', '2 Water 8', '2.1 Boiling 8', '2.2 Cooling 11'));
  assert.ok(!skipped('let cups = 3', 'let pots = 12', 'let spoons = 40', 'let trays = 41', 'let mugs = 50', 'let jugs = 60'));
  assert.ok(!skipped('Cups sold 31', 'Pots sold 12', 'Trays sold 40', 'Mugs sold 7', 'Jugs sold 50', 'Spoons sold 2'));
  const slides = made([['# Tea', text, `Licence. ${text}`, `More. ${text}`, `And more. ${text}`, `The end. ${text}`], ...Array.from({ length: 6 }, (_, i) => [`# Leaves ${'abcdef'[i]}`, text])], [800, 450]);
  assert.equal(sections(slides)[0].to > 1, true);
});

test('a subtopic is not named after a sentence, a chapter number or the whole lecture', () => {
  const name = (slides, ...heads) => nameFrom({ from: 1, headings: heads.map((text, i) => ({ text, page: i + 1, strong: true, level: 2 })) }, slides);
  assert.equal(name(false, 'Chapter 1', 'We now turn to cups', 'In summary', 'Warming the pot'), 'Warming the pot');
  assert.equal(name(false, 'Cups and saucers', 'Pots'), 'Cups and saucers, Pots');
  assert.equal(name(true, 'Everything about tea', 'Warming the pot'), 'Warming the pot');
});

test('a book of exercises is split at each one, and not at the lists inside them', () => {
  const pages = made(Array.from({ length: 8 }, (_, i) => [`* Exercise ${i < 4 ? 1 : 2}.${(i % 4) + 1}`, 'Questions', '1. Boil it.', '2. Pour it.', '3. Drink it.', 'Solution', '1. Boiled.', '2. Poured.', '3. Drunk.']));
  assert.deepEqual(findQuestions(pages).map((q) => [q.number, q.solution.length]), ['1.1', '1.2', '1.3', '1.4', '2.1', '2.2', '2.3', '2.4'].map((n) => [n, 4]));
});

test('questions are found when they start again, carry on, have steps in them, or are in two columns', () => {
  // [how far in, words, and for two columns how far down and how far across it goes].
  const pages = (...all) => all.map((lines, k) => ({ n: k + 1, width: 600, height: 800, lines: inColumns(lines.map(([x, text, y, right], i) => ({ text, rect: [x, y ?? 60 + i * 20, right ?? 540, (y ?? 60 + i * 20) + 13], size: 10 })), 600, 800) }));
  const say = (...names) => names.flatMap((n) => [[60, `${n} Explain why the kettle boils`], [85, 'and say what it is for.']]);
  const found = (...all) => findQuestions(pages(...all)).map((q) => q.number).join(' ');
  assert.equal(found([[60, 'Section A'], ...say('1.', '2.', '3.', '4.'), [60, 'Section B: answer one'], ...say('1.', '2.')]), '1 2 3 4 1 (2) 2 (2)');
  assert.equal(found(['1.', '2.'].flatMap((n) => [[60, `${n} Make the tea:`], ...[1, 2, 3].map((k) => [85, `${k}. do this`])])), '1 2');
  assert.equal(found(say('5.', '6.', '7.')), '5 6 7');
  assert.equal(found(say('Question One:', 'Question Two:')), '1 2');
  assert.equal(found(say('I.', 'II.', 'III.')), '1 2 3');
  const column = (x, from) => [0, 1, 2].flatMap((k) => [0, 1].map((n) => [x + n * 12, n ? 'and this line fills the column' : `${from + k}. Explain why the kettle boils`, 100 + k * 60 + n * 16, x + 235]));
  const [page] = pages([[200, 'Sheet 1', 40, 400], ...column(315, 4), ...column(50, 1)]);
  assert.equal(findQuestions([page]).map((q) => q.number).join(' '), '1 2 3 4 5 6');
  assert.ok(page.lines.at(-1).side > 285 && page.lines.at(-1).side < 316 && !page.lines[1].side);
});

const numbers = (pages) => findQuestions(pages).map((q) => `${q.number}: ${asRanges(q.lines, 'Q')}${q.solution.length ? ` / ${asRanges(q.solution, 'S')}` : ''}`);
test('questions are found by their numbers, whatever the style, and lists inside them are left alone', () => {
  assert.deepEqual(numbers(made([['Sheet 1', '1. First', '   1. a step', '   2. another', '2. Second', '(a) part'], ['3. Third', 'the end', 'Section B', '4. Fourth']])), ['1: Q2-Q4', '2: Q5-Q6', '3: Q7-Q8', '4: Q10']);
  assert.deepEqual(numbers(made([['Exercise 2.1. One', 'more', 'Exercise 2.2. Two']])), ['2.1: Q1-Q2', '2.2: Q3']);
  assert.deepEqual(numbers(made([['Question 1', 'Say why.', 'Question 1 continued', '(b) And how.', 'Question 2', 'Draw it.']])), ['1: Q1-Q4', '2: Q5-Q6']);
  // An answer straight after its question, and one after each part.
  assert.deepEqual(numbers(made([['1. One', 'Solution. Yes.', 'Because.', '2. Two', '(a) this', 'Answer: 4', '(b) that', 'Answer: 5']])), ['1: Q1 / S2-S3', '2: Q4-Q5, Q7 / S6, S8']);
  // A sentence that runs on, and the sheet's title at the top of the next page.
  assert.deepEqual(numbers(made([['Boiling water well', '1. Say whether it has', 'solutions.', '2. Two'], ['Boiling water well', 'and a half']])), ['1: Q2-Q3', '2: Q4, Q6']);
  assert.deepEqual(numbers(made([['Nothing to do here', 'at all']])), []);
});

test('answers are found by the question’s number, even when the section number is different', () => {
  const found = (pages, list) => [...findSolutions(made(pages), list)].map(([n, l]) => `${n}: ${asRanges(l, 'S')}`);
  assert.deepEqual(found([['Solutions', '1. It is 4.', 'So yes.', '2. It is 5.']], ['1', '2', '3']), ['1: S2-S3', '2: S4']);
  assert.deepEqual(found([['Exercise 1.1. One', 'Exercise 1.2. Two', '2 Solutions', 'Solution 2.1. Four', 'Solution 2.2. Five', 'or six']], ['1.1', '1.2']), ['1.1: S4', '1.2: S5-S6']);
  // Its own list of questions shows that 2.1 answers question 1.1, though there is a question 2.1 as well.
  assert.deepEqual(found([['Exercise 1.1. One', 'Exercise 1.2. Two', '2 Solutions', 'Solution 2.1. Four', 'Solution 2.2. Five']], ['1.1', '1.2', '2.1', '2.2']), ['1.1: S4', '1.2: S5']);
  // The question is written out again first.
  assert.deepEqual(found([['1. One?', 'Solution: Four', '2. Two?', 'Solution: Five']], ['1', '2']), ['1: S2', '2: S4']);
});

test('the clues are weighed up, the rest of the sheet helps, and only a clear winner is sure', () => {
  assert.ok(Math.abs(alike([1, 0], [2, 0]) - 1) < 1e-9 && alike([1, 0], [0, 1]) === 0);
  const words = shared('Boil the kettle', ['Kettles: Boiling. Boil water', 'Cups: Washing. Clean them']);
  assert.ok(words[0] > 0 && words[1] === 0);
  const row = weigh({ about: [0.5, 0.48, 0.1], examples: [0.5, 0.48, 0.1], words: [0, 0, 0], picks: [1, 0] });
  assert.equal(decide(row).top, 1);
  // Four subtopics in two topics. The middle question could be either topic, and its neighbours settle it.
  const [, middle] = together([[4, 1, 0, 0], [1, 0, 1.1, 0], [4, 1, 0, 0]], [0, 0, 1, 1]);
  assert.equal(decide(middle).top, 0);
  assert.equal(decide(together([[1, 0, 1.1, 0]], [0, 0, 1, 1], { alone: true })[0]).top, 2);
  const close = [0, -0.2, -5];
  assert.deepEqual([decide(close).sure, decide(close).choices], [false, [0, 1, 2]]);
  assert.deepEqual([decide(lookAgain(close, [2, 1, 0], { B: -0.01, C: -6 })).top, decide(lookAgain(close, [2, 1, 0], { B: -0.01, C: -6 })).sure], [1, true]);
});

const good = { ask: 'What is $2 + 2$?', right: '$4$', wrong: ['$3$', '$5$', '$22$'], why: 'Count on two from two.' };
test('a quiz question has to make sense, and be got right by a try that can’t see the answer', () => {
  const fault = (more) => quizFault({ ...good, ...more }, mathsProblems);
  assert.equal(fault({}), null);
  assert.equal(fault({ wrong: ['$\\frac{8}{2}$', '$5$', '$6$'] }), 'same');
  // Worked out, two choices can be the same. It only matters when one of them is the right one.
  for (const same of ['$2^{2}$', '$5 - 1$', '$400\\%$', '$(1 + 1) \\times 2$']) assert.equal(fault({ wrong: [same, '$5$', '$6$'] }), 'same', same);
  assert.equal(fault({ wrong: ['$\\frac{1}{2}$', '$0.5$', '$x^2$'] }), null);
  // So can two with letters in them.
  const twice = (right, other) => fault({ right, wrong: [other, 'none', 'all'] }) === 'same';
  for (const [a, b] of [['$\\binom{n}{2} = \\frac{n(n-1)}{2}$', 'n(n-1)/2'], ['$2x + 4$', '$2(x+2)$'], ['$a_1 + a_2$', '$a_2 + a_1$'], ['$x^{2}$', '$x \\cdot x$']]) assert.ok(twice(a, b), a);
  for (const [a, b] of [['$n-1$', '$1-n$'], ['$a_1$', '$a_2$'], ['the pot', 'pot the'], ['$O(n^2)$', '$O(n)$'], ['$A \\cup B$', '$AB$']]) assert.ok(!twice(a, b), a);
  // One question on each idea is enough.
  const edges = (ask, right = '$n(n-1)/2$') => ({ ...good, ask, right });
  assert.ok(sameIdea(edges('How many handshakes are there between $n$ guests?'), edges('What is the number of handshakes when all guests shake hands?', '$\\frac{n(n-1)}{2}$')));
  assert.ok(!sameIdea(edges('How many handshakes are there between $n$ guests?'), edges('How many cups do $n$ guests need?', '$n$')));
  for (const ask of ['What is the answer in the example?', 'What does Theorem 3.1 say?', 'How many cups are in the table above?', 'How long is the way from the kettle to the cup in this network?']) assert.equal(fault({ ask }), 'page', ask);
  for (const ask of ['Which command removes all the rows of the table?', 'How is a page brought in from disk?', 'What is theft under section 2 of the Act?', 'According to the law of demand, what does a higher price do?', 'A graph joins every cup to one pot. How many leaves has this graph?', 'In this graph, ab = 1 and bc = 2. How long is the way from a to c?']) assert.equal(fault({ ask }), null, ask);
  const kettle = { ...good, right: 'Steam carries the heat away from the kettle.' };
  assert.ok(repeats(kettle, 'Steam carries heat away from the kettle') && !repeats(kettle, 'Steam is hot, so as it leaves the kettle it carries heat away.') && !repeats(good, 'Two and two make $4$.'));
  assert.equal(fault({ why: 'It is 5. Wait, no.' }), 'thinking');
  assert.equal(fault({ right: '$\\frac{4$' }), 'maths');
  // Maths without its dollars would show as it is typed. A choice that is nothing else gets them, and a sentence is written again.
  const { right, wrong } = tidyQuiz({ ...good, right: '\\frac{2}{15}', wrong: ['\\frac{1}{2} \\text{ of it}', '4', 'about \\frac{1}{2}'] });
  assert.deepEqual([right, ...wrong], ['$\\frac{2}{15}$', '$\\frac{1}{2} \\text{ of it}$', '4', 'about \\frac{1}{2}']);
  assert.equal(fault({ wrong: ['about \\frac{1}{2}', '$5$', '$6$'] }), 'maths');
  const letter = /([A-D])\. \$4\$/.exec(askCheck(good).messages[0].parts[0].text)[1];
  const other = letter === 'A' ? 'B' : 'A';
  assert.ok(passes(good, `It is 4.\nCORRECT: ${letter}`) && passes(good, `**CORRECT:** ${letter}.`));
  assert.ok(!passes(good, `CORRECT: ${letter}, ${other}`) && !passes(good, `CORRECT: ${other}`) && !passes(good, 'CORRECT: none') && !passes(good, 'I think so'));
});

test('what the model writes is made safe to keep', () => {
  assert.deepEqual(mended(JSON.parse('{"a":["$\\times \\frac{1}{2}$"]}')), { a: ['$\\times \\frac{1}{2}$'] });
  assert.equal(safe('```\n\\(x\\) and \\[y\\]\n```'), '$x$ and $$y$$');
  assert.equal(safe('ANSWER: 4\nEND\nQUIZ'), 'Answer: 4\nEnd\nQuiz');
  assert.equal(mathsProblems(flat('a_1 $\\frac{ < 5')).length, 0);
  assert.equal(finalOf('Add them.\n**ANSWER:** 4'), '4');
  assert.equal(shown('Add them.\nANSWER: 4'), 'Add them.\n\n**Answer:** 4');
});

// A whole module, with stand-ins for both models.
const words = 'Some words about it that go on for a while and end with a full stop.';
const FILES = {
  'M1/files/Lecture 1.pdf': made([['# 1 Kettles', words, words, words], ['# 2 Teapots', words, words, words]]),
  'M1/files/Sheet 1.pdf': made([['Sheet 1', '1. How hot is the kettle?', '2. How big is the teapot, x = 2?', '3. What is best?']]),
  'M1/files/Sheet 1 solutions.pdf': made([['Solutions', '1. Very hot.']]),
  'M1/files/Coursework 1.pdf': made([['1. Explain the kettle.', '2. Explain the teapot.']]),
};
function start(answer = () => undefined) {
  const mod = { id: 'm1', code: 'M1', name: 'Made up', exam: { date: '2027-05-15' }, topics: [], files: [] };
  const setup = emptySetup();
  addFiles(mod, setup, Object.entries(FILES).map(([file, p]) => ({ file, pages: p.length })));
  const saved = { mod, setup, texts: {} };
  const asked = [];
  const found = [];
  const memory = {};
  const awake = [];
  const mac = {
    async ask(body) {
      const user = body.messages[0].parts[0].text;
      const system = body.system || '';
      asked.push(system || user);
      const own = answer(system, user, body);
      if (own) return own;
      const is = (x) => /teapot/i.test(x);
      if (body.letters) return user.includes('RIGHT ANSWER') ? { ok: true, text: 'Yes', letters: { Yes: -0.1, No: -3 } } : { ok: true, text: 'A', letters: { A: -1, B: -1 } };
      if (system.startsWith('You name the parts')) return { ok: true, text: JSON.stringify({ name: is(user) ? 'Using a teapot' : 'Using a kettle', goal: 'Do it.' }) };
      if (system.startsWith('You name lectures')) return { ok: true, text: '{"topic":"Tea"}' };
      if (system.startsWith('You write quizzes')) return { ok: true, text: JSON.stringify([1, 2, 3].map((n) => ({ ...good, ask: `What is ${body.seed || ''}${n}?` }))) };
      if (system.startsWith('You check')) return { ok: true, text: `CORRECT: ${/([A-D])\. \$4\$/.exec(user)[1]}` };
      if (system.startsWith('A student has just')) return { ok: true, text: 'Two and two make four.' };
      if (system.startsWith('You type out')) return { ok: true, text: `Typed: ${user}` };
      if (system.startsWith('You file')) return { ok: true, text: `{"best":${is(user) ? 1 : 0},"second":${is(user) ? 0 : 1}}` };
      if (/^You write (worked|model)/.test(system)) return { ok: true, text: 'Look at it.\nANSWER: $4$' };
      return { ok: true, text: JSON.stringify({ questions: [1, 2, 3].map((n) => `Question ${n} about a ${is(user) ? 'teapot' : 'kettle'} and how to use it`), terms: 'x' }) };
    },
    embed: async (texts) => ({ ok: true, vectors: texts.map((t) => [/kettle/i.test(t) ? 1 : 0, /teapot/i.test(t) ? 1 : 0, 0.5]) }),
    stop() {},
    awake: async (on) => { awake.push(on); },
  };
  const page = async (file, n) => FILES[file][n - 1];
  const disk = { read: async () => structuredClone({ mod: saved.mod, setup: saved.setup }), text: async (_c, f) => saved.texts[f] || '', write: async (_c, w) => { Object.assign(saved, { mod: w.mod, setup: w.setup }); Object.assign(saved.texts, w.texts); } };
  const engine = createEngine({ disk, pdf: { page, ink: async (_f, _n, r) => r, starts: async () => [] }, maths: mathsProblems, guide: async () => '' });
  const runner = createMacRunner({ engine, mac, page, maths: mathsProblems, textOf: async (_c, f) => saved.texts[f] || '', questionOf: async (_c, q) => parseQuestion(saved.texts[`questions/${q.id}.md`]).question,
    modules: async () => [structuredClone(saved.mod)], fixed: (what) => found.push(what), remember: (now) => Object.assign(memory, now) });
  return { saved, runner, asked, awake, mac, found, memory };
}

test('a whole module is set up, with the unsure questions left for the student', async () => {
  const { saved, runner, asked, awake } = start();
  await runner.start('M1');
  assert.deepEqual([runner.state.why, runner.state.problems, runner.state.done], [null, null, true]);
  assert.deepEqual(awake, ['setup', null, 'checks', null]);
  const [topic] = saved.mod.topics;
  assert.deepEqual(topic.subtopics.map((s) => [s.name, s.questions.map((q) => q.source)]), [
    ['Kettles', ['Coursework 1, question 1', 'Sheet 1, question 1', 'Sheet 1, question 3']], ['Teapots', ['Coursework 1, question 2', 'Sheet 1, question 2']]]);
  assert.equal(parseQuiz(saved.texts['quiz/t01-01.md']).length, 3);
  // Question 3 is about neither, so it is the student's to place. The official answer is used where there is one.
  assert.deepEqual(saved.setup.unsure, [{ id: 'sheet-1-3', choices: ['t01-01', 't01-02'] }]);
  const text = (id) => parseQuestion(saved.texts[`questions/${id}.md`]);
  assert.ok(text('sheet-1-1').official.includes('Very hot') && !text('sheet-1-1').answer);
  assert.equal(text('sheet-1-2').answer, 'Look at it.\n\n**Answer:** $4$');
  // Nothing is answered for work that is still to hand in, and nobody is asked to.
  assert.ok(!text('coursework-1-1').answer && !text('coursework-1-1').official);
  assert.equal(asked.filter((a) => /^You write (worked|model)/.test(a)).length, 4);

  choose(saved.mod, saved.setup, 'sheet-1-3', 't01-02', 'What is best?');
  assert.deepEqual(topic.subtopics.map((s) => s.questions.length), [2, 3]);
  assert.deepEqual([saved.setup.unsure, saved.setup.examples['t01-02'].at(-1)], [[], 'What is best?']);
});

test('an official answer with no working gets some, when it comes to the same', async (t) => {
  const file = Object.keys(FILES).find((f) => /solutions/i.test(f));
  const was = FILES[file];
  t.after(() => { FILES[file] = was; });
  FILES[file] = made([['1. 4', '2. 7']]);
  const { saved, runner } = start();
  await runner.start('M1');
  const text = (id) => parseQuestion(saved.texts[`questions/${id}.md`]);
  assert.deepEqual([text('sheet-1-1').official, text('sheet-1-1').answer], ['1. 4', 'Look at it.\n\n**Answer:** $4$']);
  // The free model's comes to 4, so nothing is said beside a 7.
  assert.deepEqual([text('sheet-1-2').official, text('sheet-1-2').answer], ['2. 7', '']);
});

test('bad quiz questions are dropped, and answers that don’t agree are pointed out', async () => {
  const { saved, runner } = start((system, user, body) => {
    if (system.startsWith('You check') && !/What is 1\?/.test(user)) return { ok: true, text: 'CORRECT: none' };
    if (/^You write (worked|model)/.test(system)) return { ok: true, text: 'Look at it.\nANSWER: It is hot' + 'ter'.repeat(body.seed || 0) };
    if (user.includes('RIGHT ANSWER')) return { ok: true, text: 'No', letters: { No: -0.1 } };
    return undefined;
  });
  await runner.start('M1');
  assert.equal(runner.state.done, true);
  assert.equal(parseQuiz(saved.texts['quiz/t01-01.md']).length, 1);
  assert.equal(saved.setup.checks.filter((c) => /No two tries/.test(c.text)).length, 2);
});

test('it stops when the model can’t run, and carries on without doing a part twice', async () => {
  let broken = true;
  const { saved, runner, asked } = start((system) => (broken && system.startsWith('You write quizzes') ? { ok: false, why: 'memory' } : undefined));
  await runner.start('M1');
  assert.deepEqual([runner.state.why, runner.state.busy, saved.mod.topics.some((t) => !t.basic)], ['memory', false, false]);
  broken = false;
  await runner.start('M1');
  assert.equal(runner.state.done, true);
  assert.equal(asked.filter((a) => a.startsWith('You name the parts')).length, 2);
});

test('a lecture or a sheet with no words on it is kept whole, and the rest of the module goes on', async (t) => {
  const [lecture, sheet] = ['M1/files/Lecture 2.pdf', 'M1/files/Sheet 2.pdf'];
  t.after(() => { delete FILES[lecture]; delete FILES[sheet]; });
  FILES[lecture] = made([['Cups'], ['Saucers'], ['Spoons']]);
  FILES[sheet] = made([['1']]);
  const { saved, runner } = start();
  await runner.start('M1');
  assert.deepEqual([runner.state.done, runner.state.why], [true, null]);
  const sub = saved.mod.topics.flatMap((t_) => t_.subtopics).find((s) => s.notes.some((n) => n.file === lecture));
  assert.deepEqual([sub.name, sub.notes, sub.unchecked, saved.texts[`quiz/${sub.id}.md`]], ['Lecture 2', [{ file: lecture, pages: [1, 3] }], undefined, undefined]);
  assert.equal(saved.setup.checks.filter((c) => /almost no words/.test(c.text)).length, 2);
});

test('a module can be used before it is checked, and the open subtopic is checked first', async () => {
  let broken = true;
  const { saved, runner, found, asked, memory } = start((system) => (broken && system.startsWith('You check') ? { ok: false, why: 'memory' } : undefined));
  await runner.start('M1');
  // The first pass is whole. What the free model wrote says that nobody has checked it, and an official answer doesn't.
  const subs = () => saved.mod.topics[0].subtopics;
  assert.deepEqual([runner.state.done, runner.state.why, subs().map((s) => s.unchecked), subs().flatMap((s) => s.questions).filter((q) => q.unchecked).map((q) => q.id)], [true, 'memory', [true, true], ['sheet-1-3', 'sheet-1-2']]);
  assert.equal(parseQuiz(saved.texts['quiz/t01-02.md']).length, 3);
  broken = false;
  asked.length = 0;
  runner.open('M1', 't01-02');
  await runner.check();
  assert.deepEqual(found.map((f) => [f.kind, f.sub.id, f.gone, f.changed]), [['quiz', 't01-02', [], false], ['answer', 't01-02', [], false], ['quiz', 't01-01', [], false], ['answer', 't01-01', [], false]]);
  assert.ok(!subs().some((s) => s.unchecked || s.questions.some((q) => q.unchecked)));
  assert.equal(asked.filter((a) => a.startsWith('You write quizzes')).length, 0);
  assert.deepEqual(memory, { code: null, paused: false });
});

test('a wrong answer is put right when two other tries agree, and a wrong quiz question is replaced', async () => {
  const { saved, runner, found } = start((system, user, body) => {
    if (/^You write (worked|model)/.test(system)) return { ok: true, text: `Look at it.\nANSWER: ${body.seed ? 5 : 4}` };
    if (user.includes('RIGHT ANSWER')) { const same = /RIGHT ANSWER\n(\d)[\s\S]*STUDENT'S ANSWER\n(\d)/.exec(user); return { ok: true, letters: same[1] === same[2] ? { Yes: 0 } : { No: 0 } }; }
    if (system.startsWith('You check') && /What is 2\?/.test(user)) return { ok: true, text: 'CORRECT: none' };
    return undefined;
  });
  await runner.start('M1');
  assert.equal(parseQuestion(saved.texts['questions/sheet-1-2.md']).answer, 'Look at it.\n\n**Answer:** 5');
  assert.deepEqual(found.filter((f) => f.kind === 'answer').map((f) => f.changed), [true, true]);
  assert.deepEqual(found.find((f) => f.kind === 'quiz').gone, ['What is 2?']);
  const quiz = parseQuiz(saved.texts['quiz/t01-01.md']);
  assert.deepEqual([quiz.length, quiz.some((q) => q.ask === 'What is 2?')], [3, false]);
});

test('an answer is tried again, and last with a long think first', async () => {
  const tries = [];
  const { saved, runner } = start((system, user, body) => {
    if (/^You write (worked|model)/.test(system)) {
      tries.push([body.seed, !!body.think]);
      return { ok: true, text: `Look at it.\nANSWER: $${body.think ? 7 : { undefined: 4, 7: 7, 23: 9 }[body.seed]}$` };
    }
    return undefined;
  });
  await runner.start('M1');
  const mine = tries.filter((t) => t[0]).slice(0, 3);
  assert.deepEqual(mine, [[7, false], [23, false], [31, true]]);
  assert.match(parseQuestion(saved.texts['questions/sheet-1-2.md']).answer, /7\$$/);
  assert.deepEqual(saved.setup.checks.filter((c) => /No two tries/.test(c.text)), []);
});

test('a quiz explanation is written from the working that passed', async () => {
  const given = [];
  const { runner } = start((system, user) => { if (system.startsWith('A student has just')) given.push(user); return undefined; });
  await runner.start('M1');
  assert.ok(given.length && given.every((user) => /Right answer: [^\n]+\n\nWORKING\nCORRECT: [A-D]$/.test(user)), given[0]);
});

test('a proof is written again with a long think first, as two that end in the same words say little', async (t) => {
  const sheet = 'M1/files/Sheet 1.pdf';
  const was = FILES[sheet];
  t.after(() => { FILES[sheet] = was; });
  FILES[sheet] = made([['Sheet 1', '1. How hot is the kettle?', '2. Show that the teapot is round.', '3. What is best?']]);
  const tries = [];
  const { saved, runner, found } = start((system, user, body) => {
    if (!/^You write (worked|model)/.test(system)) return undefined;
    if (user.includes('teapot is round')) tries.push([body.seed, !!body.think]);
    return { ok: true, text: `${body.think ? 'Turn it, and it looks the same.' : 'Look at it.'}\nANSWER: $4$` };
  });
  await runner.start('M1');
  assert.deepEqual(tries, [[undefined, false], [31, true]]);
  assert.equal(parseQuestion(saved.texts['questions/sheet-1-2.md']).answer, 'Turn it, and it looks the same.\n\n**Answer:** $4$');
  // It wasn't wrong before, so nobody is told.
  assert.ok(found.filter((f) => f.kind === 'answer').every((f) => !f.changed));
});

test('checks can be paused, and go on again when Noodle opens', async () => {
  let pause = null;
  const { saved, runner, memory } = start((system) => { if (system.startsWith('You check')) pause?.(); return undefined; });
  pause = () => { pause = null; runner.stop(); };
  await runner.start('M1');
  assert.deepEqual([runner.state.busy, runner.state.paused, runner.state.why, memory.paused, unchecked(saved.mod).length], [false, true, null, true, 4]);
  await runner.resume(memory);
  assert.equal(unchecked(saved.mod).length, 4);
  await runner.check();
  assert.deepEqual([unchecked(saved.mod).length, memory.paused, runner.state.why], [0, false, null]);
  // A module that was half set up is finished first.
  const other = start();
  await other.runner.resume({ code: 'M1' });
  assert.deepEqual([other.runner.state.done, unchecked(other.saved.mod).length], [true, 0]);
});

test('pressing Start twice works through a module once, and Stop straight after Start stops it', async () => {
  const { runner, asked } = start();
  await Promise.all([runner.start('M1'), runner.start('M1')]);
  assert.equal(asked.filter((a) => a.startsWith('You name the parts')).length, 2);
  const other = start();
  const going = other.runner.start('M1');
  other.runner.stop();
  await going;
  assert.deepEqual([other.runner.state.busy, other.asked.length, other.memory.code], [false, 0, null]);
});

test('taking a module away waits for its check to stop, and doesn’t leave the checks paused', async () => {
  let take = null;
  const { saved, runner, memory } = start((system) => { if (system.startsWith('You check')) take?.(); return undefined; });
  let gone = null;
  take = () => { take = null; gone = runner.without('M1', async () => { const { busy } = runner.state; saved.mod.topics = []; return { ok: true, busy }; }); };
  await runner.start('M1');
  assert.deepEqual(await gone, { ok: true, busy: false });
  assert.deepEqual([runner.state.paused, memory.paused, saved.mod.topics], [false, false, []]);
});

test('a payoff-table game is worked out with arithmetic, and is not left unchecked', async () => {
  const game = '2. Zero-sum game about a teapot, payoffs to player 1. d1: (4, 1), d2: (2, 3). Find the value.';
  const line = FILES['M1/files/Sheet 1.pdf'][0].lines[2];
  const was = line.text;
  line.text = game;
  const { saved, runner, asked } = start((system, user, body) => {
    if (system.startsWith('You type')) return { ok: true, text: user };
    if (body.schema?.properties?.task) return { ok: true, text: '{"task":"zero-sum: value and mixed strategies"}' };
    if (body.schema?.properties?.rows) return { ok: true, text: '{"rows":[[4,1],[2,3]]}' };
    return undefined;
  });
  await runner.start('M1');
  line.text = was;
  assert.match(parseQuestion(saved.texts['questions/sheet-1-2.md']).answer, /The value is \$\\frac\{5\}\{2\}\$/);
  // Only question 3 was asked about, and then again when it was checked.
  assert.equal(asked.filter((a) => /^You write (worked|model)/.test(a)).length, 2);
});

test('a quiz question has to pass every try, with its choices in a different order each time', async () => {
  const places = new Set();
  let tries = 0;
  const { runner, found } = start((system, user) => {
    if (!system.startsWith('You check') || !/What is 2\?/.test(user)) return undefined;
    tries += 1;
    places.add(user);
    return tries === 3 ? { ok: true, text: 'CORRECT: none' } : undefined;
  });
  await runner.start('M1');
  assert.ok(places.size >= 3);
  assert.deepEqual(found.find((f) => f.kind === 'quiz').gone, ['What is 2?']);
});

test('a question that passes gets a new explanation, unless the new one can’t be shown', async () => {
  const { saved, runner } = start((system, user) => (system.startsWith('A student has just') && /What is 2\?/.test(user) ? { ok: true, text: 'Wait, $\\frac{4$ is right.' } : undefined));
  await runner.start('M1');
  const quiz = parseQuiz(saved.texts['quiz/t01-01.md']);
  assert.deepEqual(quiz.map((q) => q.why), ['Two and two make four.', good.why, 'Two and two make four.']);
});

test('the time left goes down as it works, and the percentage only goes up', async () => {
  const { runner } = start();
  const seen = [];
  runner.watch((s) => { if (s.busy && !s.checking) seen.push([s.percent, s.time]); });
  await runner.start('M1');
  const percents = seen.map(([p]) => p);
  assert.deepEqual(percents, [...percents].sort((a, b) => a - b));
  assert.ok(new Set(percents).size > 8 && percents.at(-1) === 100, String(percents));
  const times = seen.map(([, t]) => t).filter((t) => t !== null);
  assert.ok(times.length > 5 && times.at(-1) === 0);
});

test('a large formula is not part of a subtopic’s name', () => {
  const name = (...list) => nameFrom({ headings: list.map((text) => ({ text, strong: true, level: 2 })) }, false);
  assert.equal(name('The chain rule', 'kekx'), 'The chain rule');
  assert.equal(name('Integration by substitution', 'cos(3x) dx'), 'Integration by substitution');
  assert.equal(name('2.1 The product rule', '2.2 Stationary points'), 'The product rule and Stationary points');
  assert.equal(name('mRNA'), 'mRNA');
});

test('powers and roots typed in a sentence are shown as maths, and code is left alone', () => {
  const q = tidyQuiz({ ask: 'What is 2^10, and `2^10` in code?', right: 'sqrt(2gh)', wrong: ['2gh', 'about (1+r)^n of it', '√(x^12) cups'], why: 'So $v^2 = 2gh$, and v is sqrt(2gh), not e^(2x).' });
  assert.deepEqual([q.ask, q.right, ...q.wrong, q.why], ['What is $2^{10}$, and `2^10` in code?', '$\\sqrt{2gh}$', '2gh', 'about $(1+r)^{n}$ of it', '$\\sqrt{x^{12}}$ cups', 'So $v^2 = 2gh$, and v is $\\sqrt{2gh}$, not $e^{2x}$.']);
});

test('a quiz choice that is only typed maths is shown as maths, and never says why it is wrong', () => {
  const { right, wrong } = tidyQuiz({ ask: 'Which?', why: 'So.', right: '6x cos(3x^2)', wrong: ['e^(2x) + C', 'x^10', 'my_var', '$2x$ - This squares the exponent first.'] });
  assert.deepEqual([right, ...wrong], ['$6x \\cos(3x^2)$', '$e^{2x} + C$', '$x^{10}$', 'my_var', '$2x$']);
  const { wrong: more } = tidyQuiz({ ask: 'Which?', why: 'So.', right: '5', wrong: ['|V| - 1', 'n(n-1)/2', '5 m/s', 'C++', 'f(x) is odd', 'A', '2*x'] });
  assert.deepEqual(more, ['$|V| - 1$', '$n(n-1)/2$', '5 m/s', 'C++', 'f(x) is odd', 'A', '$2 \\cdot x$']);
  const told = tidyQuiz({ ask: 'What is the probability that both lamps are red? Choices: 0.4 0.3 Why: The sum is 0.4.', right: '0.4', wrong: ['0.3, calculated by subtracting the overlap', '$\\frac{1}{2}$ (forgetting the second lamp)', '0.2'], why: 'So.' });
  assert.deepEqual([told.ask, ...told.wrong], ['What is the probability that both lamps are red?', '0.3', '$\\frac{1}{2}$', '0.2']);
  assert.equal(tidyQuiz({ ask: 'Is it connected?', right: 'Yes, because there is a path', wrong: ['No, because it has a cycle in it'], why: '' }).wrong[0], 'No, because it has a cycle in it');
  const total = tidyQuiz({ ask: 'How many spoons?', right: '7.', wrong: ['6 because one is lost.', '8 since one is borrowed', '9'], why: 'So.' });
  assert.deepEqual([total.right, ...total.wrong], ['7', '6', '8', '9']);
  const reasons = (...wrong) => tidyQuiz({ ask: 'How many cups?', right: 'There are six cups because every pair shares one.', wrong, why: 'So.' });
  assert.deepEqual(reasons('There are four cups since there are four guests.', 'There are nine cups, because each guest brings one.', 'There are ten cups because some are spare.').wrong, ['There are four cups', 'There are nine cups', 'There are ten cups']);
  assert.equal(reasons('There are six cups because nobody drinks.', 'There are nine cups, because each guest brings one.', 'There are ten cups because some are spare.').right, 'There are six cups because every pair shares one.');
  const worked = tidyQuiz({ ask: 'How much does it cost?', right: 'The total cost is 20 pounds, found by multiplying the two numbers.', wrong: ['15 pounds, calculated by using the average price instead.', '$10$ pounds obtained by dividing one by the other', 'Found by asking the cook for 3 cups'], why: 'So.' });
  assert.deepEqual([worked.right, ...worked.wrong], ['20 pounds', '15 pounds', '$10$ pounds', 'Found by asking the cook for 3 cups']);
  const q = { ask: 'How many edges?', right: 'n times n minus 1 divided by 2', wrong: ['5', '6', '7'], why: 'So.' };
  assert.equal(quizFault(q, () => []), 'maths');
  assert.equal(quizFault({ ...q, right: 'It happens three times a day' }, () => []), null);
});

test('numbered equations, questions in a grid, parts with no number of their own and letters', () => {
  const page = (...lines) => { const list = lines.map(([x, y, text]) => ({ text, rect: [x, y, x + text.length * 5, y + 12], size: 10 })); return [{ n: 1, width: 600, height: 800, lines: inColumns(list, 600, 800) }]; };
  const found = (...lines) => findQuestions(page(...lines)).map((q) => q.number).join(' ');
  assert.equal(found(...[1, 2, 3, 4].flatMap((n) => [[60, n * 80, `${n}. Say where this line goes up, and why it does`], [220, n * 80 + 20, 'f(x) = 2x + 1'], [520, n * 80 + 20, `(${n})`]])), '1 2 3 4');
  const grid = [1, 2, 3, 4, 5].flatMap((row) => [[50, row * 60, `${2 * row - 1}. Work out the cost of a red kettle`], [62, row * 60 + 16, 'and say if it is worth buying it now'], [315, row * 60, `${2 * row}. Work out the cost of a blue kettle`], [327, row * 60 + 16, 'and say if it is worth buying it now']]);
  assert.equal(found(...grid), '1 2 3 4 5 6 7 8 9 10');
  assert.deepEqual(findQuestions(page(...grid))[1].lines, [3, 4]);
  assert.equal(found([60, 60, '1(a) Boil a kettle.'], [60, 80, '1(b) Explain the steam.'], [60, 100, '2(a) Boil another.'], [60, 120, '2(b) Compare them.'], [60, 140, '3 Describe a kettle.']), '1 2 3');
  assert.equal(found([60, 60, '1. B'], [77, 80, '2. C, because a kettle is red.'], [77, 100, '3. B'], [77, 120, '4. A']), '1 2 3 4');
  assert.equal(found([60, 60, 'Exercise A'], [60, 80, 'Boil a kettle.'], [60, 100, 'Exercise B'], [60, 120, 'Boil another.']), 'A B');
  assert.deepEqual(findQuestions(page([60, 60, '1. Boil a kettle.'], [60, 80, '2. Boil another.'], [60, 100, 'References'], [60, 120, '[1] Kettles, 2020.']))[1].lines, [2]);
});

test('a question that leans on an earlier one is answered with that one beside it', () => {
  const list = [['1', '1. A kettle holds 2 litres.'], ['2', '2. In the same kettle, how long does it take?'], ['3', '3. Repeat this for a pan.'], ['4', '4. Are the two times the same?'], ['5', '5. Use the kettle in Question 1 to make tea.']].map(([number, text]) => ({ number, text }));
  const got = leansOn(list);
  assert.deepEqual([got[0], got[1], got[3], got[4]], ['', list[0].text, '', list[0].text]);
  assert.equal(got[2], `${list[0].text}\n\n${list[1].text}`);
  const alone = ['Question 2: Problem 1 (20 Points) Alice flips a coin.', '2. Draw a line with the same length as shown below.', '2. Count the pairs of socks. Then work on the same pairs again.', '2. Find the depth of the tree with $n$ leaves, and its width for the same $n$.'];
  for (const text of alone) assert.deepEqual(leansOn([list[0], { number: '2', text }]), ['', ''], text);
  const { messages } = askAnswer({ question: list[1].text, intro: '', before: got[1], name: 'Kettles' });
  assert.match(messages[0].parts[0].text, /^THE EARLIER QUESTION[^\n]*\n1\. A kettle holds/);
  // What it came to goes along, when that is known.
  const known = withAnswers(got[2], [{ text: list[0].text, final: '$2$ litres' }, { text: list[1].text, final: '' }, { text: 'Another question.', final: '9' }]);
  assert.equal(known, `${list[0].text}\n\nITS ANSWER, WHICH IS RIGHT: $2$ litres\n\n${list[1].text}`);
  assert.equal(muses('This does not immediately create a contradiction. We must refine the bound.') && !muses('This gives a contradiction, so the kettle is full.'), true);
  assert.equal(muses('So it is 4. Wait, let me check.') && muses('Is it full? No, it is not.'), true);
  assert.equal(shown('**2. In the same kettle, how long does it take?**\n\nIt takes 4 minutes.\nANSWER: 4', list[1].text), 'It takes 4 minutes.\n\n**Answer:** 4');
  assert.equal(shown('It takes 4 minutes.\nANSWER: 4', list[1].text), 'It takes 4 minutes.\n\n**Answer:** 4');
  assert.equal(shown('Here are the worked solutions for the problems.\n\n### Problem 2\n\nIt takes 4 minutes.\nANSWER: 4'), 'It takes 4 minutes.\n\n**Answer:** 4');
  assert.equal(shown('2. Boil it. By the theorem provided, it is hot.\nANSWER: 4'), 'Boil it. By the theorem, it is hot.\n\n**Answer:** 4');
  assert.equal(shown('Boil it.\n\nANSWER: (a) \\frac{2m}{n} v, (b) 4'), 'Boil it.\n\n**Answer:** (a) $\\frac{2m}{n} v$, (b) 4');
  assert.equal(safe("So $m v'_1^2 = v'_{2}^2$, not v'_1."), "So $m {v'_1}^2 = {v'_{2}}^2$, not v'_1.");
  assert.deepEqual(mathsProblems("$m {v'_1}^2$"), []);
  assert.deepEqual(tidyQuiz({ ...good, right: '9 4', wrong: ['1 3, because the kettle was first.', '4 4', '9 1, since it is hot today.'] }).wrong, ['1 3', '4 4', '9 1']);
  assert.equal(shown('1. Boil it.\n2. Pour it.\n\nANSWER: 4'), '1. Boil it.\n2. Pour it.\n\n**Answer:** 4');
  assert.equal(level('Edges $s_a = 3$, $a_{bc}$ and $x_i$.', 'Edges sa = 3, abc and x_{i}.'), 'Edges $sa = 3$, $abc$ and $x_i$.');
  assert.equal(level('There is one when $n$ is $^{+}$even.', 'There is one when n is\neven.'), 'There is one when $n$ is even.');
  assert.equal(level('$x_1 + s_a$', 'x1 + s_{a}, sa'), '$x_1 + s_a$');
  assert.equal(muses('Let us wait for 5 minutes. Let $x$ be the time.'), false);
});

test('a part the free model left out is asked for by itself', async () => {
  const question = 'Question 3\n(a) Say what a kettle is.\n(b) Explain (as above) how it boils. [5]\n(c) Draw one.';
  assert.deepEqual([partsOf(question), partsOf('Find $f(a) $ and say why.'), partsOf('(a) Only one.')], [['a', 'b', 'c'], [], []]);
  assert.deepEqual(missingParts('**(a)** A pot.\n\nPart b: It gets hot.', ['a', 'b', 'c']), ['c']);
  const said = ['(a) A pot.\n(b) It gets hot.\nANSWER: hot', 'A drawing.\nANSWER: drawn'];
  assert.deepEqual(missingParts('(a) A pot.\n\n**Answer:** (a) a pot (b) it boils', ['a', 'b']), ['b']);
  const asked = [];
  const reply = async (body) => { asked.push(body.messages[0].parts[0].text); return { ok: true, text: said[asked.length - 1] }; };
  const got = await workOut({ reply, maths: mathsProblems }, { question, intro: '', name: 'Kettles' });
  assert.deepEqual([asked.length, got.final], [2, 'hot (c) drawn']);
  assert.match(asked[0], /Answer all 3 parts, \(a\), \(b\) and \(c\)/);
  assert.match(asked[1], /Answer only part \(c\)/);
  assert.equal(got.text, '(a) A pot.\n(b) It gets hot.\n\n(c) A drawing.\n\n**Answer:** hot (c) drawn');
  // One that starts on (a) without saying so has still answered it.
  const unsaid = async () => ({ ok: true, text: `A kettle is ${'a pot that is used for boiling water '.repeat(3)}.\n\n**(b)** It gets hot.\n\n(c) A drawing.\n\nANSWER: done` });
  assert.match((await workOut({ reply: unsaid, maths: mathsProblems }, { question, name: 'Kettles' })).text, /^\(a\) A kettle[\s\S]*\(c\) A drawing\.\n\n\*\*Answer:\*\* done$/);
});

test('where a sheet is in the module is only known from others with the same name', () => {
  const sheets = ['Sheet 10', 'Sheet 2', 'Sheet 1', 'Sheet 3'];
  assert.deepEqual(['Sheet 1', 'Sheet 10'].map((n) => placeIn(n, sheets)), [0.125, 0.875]);
  assert.equal(placeIn('PS1', ['Coursework 1', 'Exercises2', 'IMG 2041', 'PS1']), null);
  assert.equal(placeIn('Sheet 1', sheets.slice(0, 3)), null);
});

test('words with no maths in them are told from ones with maths, so that nobody has to type them out', () => {
  for (const words of ['3. B', '2. C. Each of the 12 has been copied.', 'Q3. A red kettle is mixed with a blue one. (a) What comes out? (b) Why?', 'Which is largest?\nA. The kettle\nB. The pan']) assert.equal(isPlain(words), true, words);
  for (const words of ['Let n be even.', '5. C. 24 = 16.', 'x + y', 'Find f(3).', 'the 2-norm of v', 'scored 3/4']) assert.equal(isPlain(words), false, words);
});

test('typing out that goes on to make things up is turned away', () => {
  assert.equal(invents('3. B\n(a) The expression $x^{2}$ is a perfect square trinomial. The quadratic formula follows.', '3. B n = 4'), true);
  assert.equal(invents('The function $\\frac{1}{x}$ is differentiable everywhere else.', 'The function 1 x is differen-\ntiable everywhere else.'), false);
});

test('two quiz questions that ask the same are seen, and a reason says nothing about the other choices', () => {
  const q = (ask, right, why = 'So.') => ({ ask, right, wrong: ['It melts', '12', '9'], why });
  assert.equal(sameIdea(q('What marks the change from a cold kettle to a boiling kettle?', 'Bubbles rise'), q('Which event marks the change from a cold kettle to a boiling kettle in a kitchen?', 'Bubbles rise to the top of the water')), true);
  assert.equal(sameIdea(q('Ann boils 0.4 litres and Ben boils 0.7 litres of water. How much is that?', '1.1'), q('Ann boils 0.4 litres and Ben boils 0.7 litres of water. Who boils more?', 'Ben')), true);
  assert.equal(sameIdea(q('Ann boils 0.4 litres and Ben boils 0.7 litres of water. How much is that?', '1.1'), q('Ann boils 0.2 litres and Ben boils 0.7 litres of water. How much is that?', '0.9')), false);
  assert.equal(sameIdea(q('Which condition must hold for the kettle method to guarantee hot tea?', 'The water is boiling'), q('What must be true about water for the kettle method to guarantee that tea is really hot?', 'The water must be boiling or hotter.')), true);
  assert.equal(onlyRight(q('How hot?', '10', 'Four and six make 10. 12 counts a cup twice. The other options are guesses.')), 'Four and six make 10.');
  assert.equal(onlyRight(q('How hot?', '10', 'The choice is easy.')), 'The choice is easy.');
  assert.equal(tidyQuiz(q('How hot?', '10', 'The text states that water boils at 100.')).why, 'Water boils at 100.');
  assert.equal(tidyQuiz(q('How hot?', '10', "According to the section 'Heat and steam,' it boils. As stated in the notes, steam rises.")).why, 'It boils. Steam rises.');
});

test('a lecture on only a few slides still has a few subtopics', () => {
  const titles = ['Kettles', 'Filling it', 'Filling a big one', 'Boiling', 'Boiling in the hills', 'Pouring', 'Pouring slowly', 'Cleaning', 'Cleaning the lid', 'Storing'];
  const pages = made(titles.map((t) => [`# ${t}`, words, words])).map((p) => ({ ...p, width: 960, height: 540 }));
  const got = sections(pages, titles.map((_, k) => [0, 1, 2, 3, 4].map((n) => (n === Math.floor(k / 2) ? 1 : 0.2))));
  assert.ok(got.length >= 3 && got.length <= 5, String(got.length));
});

test('a short handout has a subtopic for each heading with enough under it', () => {
  const long = Array.from({ length: 12 }, () => words);
  const pages = made([['# Tea for everyone', '## Introduction', words, '## Filling the kettle', ...long, '## Boiling it', words], [...long, '## Warming the pot', ...long, '## Summary', words, '## References', words]]);
  const got = sections(pages).filter((s) => !s.skip);
  assert.deepEqual(got.map((s) => [s.from, s.to, nameFrom(s, false)]), [[1, 1, 'Filling the kettle'], [1, 2, 'Boiling it'], [2, 2, 'Warming the pot']]);
  assert.ok(got.every((s) => s.start === undefined) && got[1].words.startsWith('Boiling it') && !got[1].words.includes('Warming'));
});

test('assessed questions at the end of a practice sheet are left out, unless they are solved', () => {
  const sheet = ['1. What is a kettle?', '2. What is a teapot?', 'Assessed problems for week 4', 'Question 1. Draw a kettle.', 'Question 2. Draw a teapot.'];
  assert.deepEqual(findQuestions(made([sheet])).map((q) => [q.number, q.lines]), [['1', [1]], ['2', [2]]]);
  assert.deepEqual([assessedPart(made([sheet])), assessedPart(made([sheet.slice(2)])), assessedPart(made([[...sheet, 'Solution: like this.']]))], [[3, 5], null, null]);
});

test('what comes after the last question, under a heading of its own, is not part of it', () => {
  const pages = made([['1. What is a kettle?', '2. What is a teapot?', '## Marking', 'Half of it is for tidy writing.']]);
  assert.deepEqual(findQuestions(pages).map((q) => q.lines), [[1], [2]]);
});

test('slides are divided where their own bookmarks say, and the plan at the start goes with the first part', () => {
  const titles = ['Everyday tea', 'Last time', 'Today', 'Kettles', 'Filling it', 'Boiling', 'Pots', 'Warming the pot', 'Leaves', 'Kinds of leaf', 'Steeping', 'Milk'];
  const pages = made(titles.map((t) => [`# ${t}`, words, words])).map((p) => ({ ...p, width: 960, height: 540 }));
  const marks = { 4: 'All about kettles', 7: 'Teapots', 9: 'Tea leaves' };
  const got = sections(pages.map((p) => (marks[p.n] ? { ...p, marks: [{ depth: 0, text: marks[p.n] }] } : p)));
  assert.deepEqual(got.filter((s) => s.to < 9).map((s) => [s.from, s.to, nameFrom(s, true)]), [[1, 6, 'All about kettles'], [7, 8, 'Teapots']]);
  assert.ok(got.some((s) => s.from === 9));
  // A bookmark for every slide says nothing about where the parts are.
  assert.deepEqual(sections(pages.map((p) => ({ ...p, marks: [{ depth: 0, text: titles[p.n - 1] }] }))).map((s) => [s.from, s.to]), sections(pages).map((s) => [s.from, s.to]));
});

test('a header on both pages of a short paper is not part of a question', () => {
  const at = (text, y, x = 70) => ({ text, rect: [x, y, x + 200, y + 10], size: 11 });
  const pages = [[at('AB101', 30), at('1. Say what a kettle is.', 200), at('2. Boil it.', 400), at('Turn over', 780)], [at('AB101', 30), at('and pour it out.', 90), at('3. Drink it.', 300), at('Turn over', 780)]].map((lines, k) => ({ n: k + 1, width: 595, height: 842, lines }));
  assert.deepEqual(findQuestions(pages).map((q) => q.lines), [[2], [3, 6], [7]]);
});

test('answers to some of the questions are found when numbers are missing in between', () => {
  const pages = made([['1. 14 cups', '2. 3 minutes', '4. a teapot', '7. milk']]);
  assert.deepEqual([...findSolutions(pages, ['1', '2', '3', '4', '5', '6', '7'])], [['1', [1]], ['2', [2]], ['4', [3]], ['7', [4]]]);
});

test('a handout is named by what its title says after what it is, and never by the course code', () => {
  const head = (...texts) => ({ headings: texts.map((text) => ({ page: 1, text, level: 2 })) });
  assert.equal(nameFrom(head('AB101 Kitchens', 'Handout for week 4: Kettles and teapots', 'Filling it'), false), 'Kettles and teapots');
  assert.equal(nameFrom(head('AB101 Kitchens', 'Filling it', 'Boiling it'), false), 'Filling it and Boiling it');
  // The title of numbered notes is the name of all of them, and not of the first part.
  assert.equal(nameFrom(head('AB101 Kitchens', 'Notes: kettles and teapots', '1 Filling it'), false), 'Filling it');
  assert.equal(titleFrom(head('AB101 Kitchens', 'Notes: kettles and teapots', '1 Filling it')), 'kettles and teapots');
});

test('a question is turned away when a wrong choice is right too, however it is written', () => {
  const q = { ask: 'Which is the chance of both?', right: '$P(A|B)P(B)$', wrong: ['$P(B|A)P(A)$', '$P(A)P(B)$', '$P(A) + P(B)$'], why: 'That is the rule.' };
  assert.equal(quizFault(q, () => []), 'same');
  assert.equal(quizFault({ ...q, wrong: ['$P(A|B)P(A)$', '$P(A)P(B)$', '$P(A) + P(B)$'] }, () => []), null);
  assert.equal(quizFault({ ...q, right: '$P(A|B) = P(B|A)P(A)/P(B)$', wrong: ['$P(B|A) = P(B|A)P(A)/P(B)$', '$P(A) = 0.3$', '$P(B) = 0.3$'] }, () => []), null);
  assert.equal(quizFault({ ...q, right: '$P(A|B) = P(B|A)P(A)/P(B)$', wrong: ['$P(A \\cap B)/P(B)$', '$P(A)$', '$P(B)$'] }, () => []), 'same');
  const twice = (right) => ({ ask: 'A bag has 2 red and 8 blue tea towels. What share are red?', right, wrong: ['1'] });
  assert.equal(sameIdea(twice('1 over 5'), twice('1/5')), true);
});

test('final answers that are numbers are compared without asking, and shown as maths', () => {
  assert.deepEqual([sameFinal('\\frac{15}{28}', '$\\frac{15}{28}$'), sameFinal('$P = 15/28$', '0.536'), sameFinal('$\\frac{4}{7}$', '5/7'), sameFinal('two', '2'), sameFinal('1.5 m', '15 m'), sameFinal('**Yes**, it is $K_4$.', 'yes it is $K_{4}$'), sameFinal('50%', '0.5'), sameFinal('x = 3, y = 4', 'x = 2, y = 4')], [true, true, false, null, null, true, true, null]);
  assert.equal(shown('So it is.\nANSWER: \\frac{15}{28}'), 'So it is.\n\n**Answer:** $\\frac{15}{28}$');
});

test('a name with an index in a quiz is shown as maths', () => {
  const q = tidyQuiz({ ask: 'How many edges has K_4, and $K_5$?', right: 'a_{ij} of them', wrong: ['snake_case', 'K_n'], why: 'In K_n, n_1 is 3.' });
  assert.deepEqual([q.ask, q.right, ...q.wrong, q.why], ['How many edges has $K_4$, and $K_5$?', '$a_{ij}$ of them', 'snake_case', '$K_n$', 'In $K_n$, $n_1$ is 3.']);
});
