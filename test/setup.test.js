import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { mathsProblems } from '../app/js/markdown.js';
import { problems } from '../scripts/check-modules.js';
import { guessKind, looksDue, sheetFor } from '../app/js/setup/kinds.js';
import { areaOf, ranges, readReply } from '../app/js/setup/reply.js';
import { cropLines } from '../app/js/setup/crop.js';
import { inkBox, toLines } from '../app/js/setup/lines.js';
import { addFiles, arrange, emptySetup, readGuide } from '../app/js/setup/steps.js';
import { createEngine, fixPrompt } from '../app/js/setup/engine.js';
import { createRunner } from '../app/js/setup/runner.js';
import { createAnswers } from '../app/js/setup/claude.js';

const guide = fs.readFileSync(new URL('../app/setup/guide.md', import.meta.url), 'utf8');

test('files are recognised by their names, then by their folders', () => {
  const is = { 'Lecture_03.pdf': 'notes', 'ProblemSheet2.pdf': 'sheet', 'Sheet 2 Solutions.pdf': 'solutions', 'ps4.pdf': 'sheet', 'ps4_sols.pdf': 'solutions', 'Exam 2023.pdf': 'paper', '2022.pdf': 'paper', 'Past papers/CS1 2021.pdf': 'paper', 'Week 4/trees.pdf': 'notes', 'Module handbook.pdf': 'other', 'cw1.pdf': 'sheet', 'something.pdf': 'notes', 'L1_slides_FINAL (1).pdf': 'notes', 'Final 2023.pdf': 'paper', 'exercises2.pdf': 'sheet', 'module info.pdf': 'other' };
  for (const [name, kind] of Object.entries(is)) assert.equal(guessKind(name), kind, name);
  assert.equal(guessKind('something.pdf', 600), 'textbook');
  // A name that says nothing leaves it to what the first page says, and then to the folder.
  const says = (...lines) => guessKind('Week 4/IMG_2041.pdf', 2, { lines, wide: false });
  assert.deepEqual([says('Extra practice: cups'), says('Kettles', 'Time allowed: 1 hour'), says('Kettles: Solutions'), says('Kettles are for boiling water.'), says('K1', 'Exercise 1 Boil it.', 'Exercise 2 Pour it.', 'Exercise 3 Drink it.')], ['sheet', 'paper', 'solutions', 'notes', 'sheet']);
  assert.equal(guessKind('wk4v3.pdf', 20, { lines: ['Exercises for later'], wide: true }), 'notes');
  assert.ok(looksDue('a.pdf', { lines: ['Kettles', 'Worth 15% of the module. Hand in by noon.'] }) && !looksDue('a.pdf', { lines: ['Hand in is not needed'] }));
  assert.ok(looksDue('Coursework 1.pdf') && !looksDue('Sheet 1.pdf'));
  assert.equal(sheetFor('ps4_sols.pdf', ['ps3.pdf', 'ps4.pdf']), 'ps4.pdf');
  assert.equal(sheetFor('Answers 2.pdf', ['Sheet 1.pdf', 'Sheet 2.pdf']), 'Sheet 2.pdf');
  assert.equal(sheetFor('Answers.pdf', ['Sheet 1.pdf', 'Sheet 2.pdf']), null);
});

test('a lecture can have any of the other words in its title', () => {
  for (const name of ['Lecture 10 Solutions of linear equations', 'Chapter 7 Exercise and health', 'lecture_5_problem_solving', 'Seminar 3 slides', 'Lec 4 - Exam technique', 'Paper chromatography']) assert.equal(guessKind(`${name}.pdf`), 'notes', name);
  for (const name of ['Lecture 4 exercises', 'Chapter 2 practice problems', 'Revision questions', 'ES1', 'Example class 2']) assert.equal(guessKind(`${name}.pdf`), 'sheet', name);
  for (const name of ['AB101 Essay', 'Essay 2', 'Essay titles', 'Assessed essay', 'Assessment 1']) assert.equal(guessKind(`${name}.pdf`), 'sheet', name);
  assert.ok(guessKind('How to write an essay well.pdf') === 'notes' && guessKind('x1.pdf', 1, { lines: ['AB101 assessed essay', 'Deadline: Friday'], wide: false }) === 'sheet');
  for (const name of ['PS2sol', 'Sheet1Solutions', 'Tutorial4_ans', 'Chapter 3 solutions', 'Solutions of Sheet 2', '2018 Feedback and solutions']) assert.equal(guessKind(`${name}.pdf`), 'solutions', name);
  for (const name of ['MA106 2018-19', 'Exam 2019', 'Topic 3 exam questions']) assert.equal(guessKind(`${name}.pdf`), 'paper', name);
  for (const name of ['Formula sheet', 'Assessment brief', 'Coursework marking criteria']) assert.equal(guessKind(`${name}.pdf`), 'other', name);
});

test('a file with both questions and solutions is a sheet, unless the sheet is there on its own', () => {
  const kinds = (...names) => { const setup = emptySetup(); addFiles({ id: 'm1', code: 'M1', topics: [], files: [] }, setup, names.map((n) => ({ file: `M1/files/${n}.pdf`, pages: 2 }))); return Object.values(setup.files).map((f) => f.kind); };
  assert.deepEqual(kinds('Problem Set 4 with solutions'), ['sheet']);
  assert.deepEqual(kinds('Sheet 3 with solutions', 'Sheet 3'), ['solutions', 'sheet']);
  assert.deepEqual(kinds('Exam 2020 (and answers)', 'Exam 2019'), ['paper', 'paper']);
  assert.deepEqual(kinds('PS4 solutions'), ['solutions']);
});

test('solutions find their sheet however the two are named, and never another kind of sheet', () => {
  const sheets = ['MA106_PS3.pdf', 'MA106_PS10.pdf', 'Tutorial 3.pdf', 'Exam 2019.pdf'];
  for (const [name, sheet] of Object.entries({ 'PS3 solutions': 0, 'ps03_Solutions_v2': 0, 'Problem set 3 solutions (1)': 0, 'PS10sol': 1, 'Tutorial3_ans': 2, '2019 mark scheme': 3 })) assert.equal(sheetFor(`${name}.pdf`, sheets), sheets[sheet], name);
  for (const name of ['Homework 3 solutions', 'PS4 solutions', 'Solutions 3', 'Solutions']) assert.equal(sheetFor(`${name}.pdf`, sheets), null, name);
});

test('replies are read whatever is around them', () => {
  const got = readReply('Sure!\n\n```text\nREPLY: ab12\n**QUESTION:** 3\nLINES: Q1-Q4\nTEXT:\nRun this.\n~~~sql\nBEGIN\nEND\n~~~\n```python\nx = 1\n```\nANSWER: It is $x$.\nEND\n```\nAnything else?');
  assert.deepEqual(got.map((x) => x.key), ['REPLY', 'QUESTION', 'LINES', 'TEXT', 'ANSWER', 'END']);
  assert.ok(got[3].value.includes('BEGIN\nEND\n~~~') && got[3].value.endsWith('x = 1\n```'));
  assert.equal(got[1].value, '3');
  assert.equal(readReply('REPLY: ab12\nTOPIC: A').at(-1).key, 'TOPIC');
  assert.deepEqual(ranges('3-6, 9 and 11 to 12'), [[3, 6], [9, 9], [11, 12]]);
  assert.deepEqual(ranges('Q3–Q6', 'Q'), [[3, 6]]);
  assert.equal(ranges('6-3'), null);
  assert.deepEqual(areaOf('page 2, 20-45%'), { page: 2, from: 20, to: 45 });
  assert.equal(areaOf('page 2, 60-45'), null);
});

test('what is raised or lowered on a line is marked', () => {
  const item = (str, x, y, size = 10) => ({ str, width: str.length * 5, transform: [size, 0, 0, size, x, y] });
  const maths = (...items) => toLines(items, (x, y) => [x, 800 - y])[0].maths;
  assert.equal(maths(item('So', 10, 700), item(' ', 20, 700), item('5', 25, 700), item('3', 30, 704, 7), item(' ', 35, 700), item('= 125 and x', 40, 700), item('n', 95, 698, 7), item(' ', 100, 700), item('> 0', 105, 700)), 'So 5^{3} = 125 and x_{n} > 0');
  assert.equal(maths(item('p =', 10, 700), item('2', 30, 704, 7), item('5', 30, 696, 7), item('.', 36, 700)), 'p = \\frac{2}{5}.');
  // Plain words, and small ones beside them, are left as they are.
  assert.equal(maths(item('The bear', 10, 700), item('from here', 52, 698, 7)), undefined);
  assert.equal(maths(item('Plain words', 10, 700)), undefined);
});

test('the formulas of a page printed from a browser go back into the gaps they left', () => {
  const item = (str, x, y, size = 10) => ({ str, width: str.length * 5, transform: [size, 0, 0, size, x, y] });
  const words = [item('1. Differentiate', 10, 700), item('by hand.', 130, 700), item('2. Find', 10, 660), item('for', 80, 660), item('positive.', 110, 660), item('3. Solve', 10, 620), item('.', 90, 620), item('4. Rest.', 10, 580)];
  const maths = [item('f(x)', 95, 700), item('1', 62, 664, 7), item('x', 62, 655, 7), item('x', 98, 660), item('e', 53, 620), item('2', 58, 624, 7), item('= 5', 65, 620)];
  const place = (x, y) => [x, 800 - y];
  assert.deepEqual(toLines([...words, ...maths], place).map((l) => l.text), ['1. Differentiate f(x) by hand.', '2. Find 1 x for x positive.', '3. Solve e2 = 5 .', '4. Rest.']);
  assert.equal(toLines([...words, item('A second column', 300, 700), item('goes on', 300, 660), item('to here', 300, 620)], place).length, 7);
});

test('scraps of a PDF become lines, and ink becomes a box', () => {
  const item = (str, x, y, size = 10) => ({ str, width: str.length * 5, transform: [size, 0, 0, size, x, y] });
  assert.equal(toLines([item('𝑥 + 𝜆ℎ in ℝ', 10, 700)], (x, y) => [x, 800 - y])[0].text, 'x + λh in ℝ');
  const got = toLines([item('x', 10, 700), item('2', 15, 704, 6), item('is', 24, 700), item('Next', 10, 680)], (x, y) => [x, 800 - y]);
  assert.deepEqual(got.map((l) => l.text), ['x2 is', 'Next']);
  const data = new Uint8ClampedArray(5 * 4 * 4).fill(255);
  data.set([0, 0, 0], (2 * 5 + 1) * 4);
  assert.deepEqual(inkBox({ data, width: 5, height: 4 }), [1, 2, 2, 3]);
  assert.equal(inkBox({ data: new Uint8ClampedArray(80).fill(255), width: 5, height: 4 }), null);
});

// Pages 600 by 800 with a line of text every 20 from 50 down. A gap is a blank string.
const paper = (files) => ({
  page: async (file, n) => ({ width: 600, height: 800, lines: files[file][n - 1].map((text, i) => ({ text, rect: [50, 50 + i * 20, 400, 62 + i * 20] })).filter((l) => l.text) }),
  ink: async (_f, _n, r) => r,
  starts: async (file) => files[file].map((p, i) => ({ page: i + 1, text: p.join(' ') })),
});

test('a question is cut from its first line to the next one, over pages too', async () => {
  const pdf = paper({ a: [['1. First', 'more', '', '', '2. Second'], ['the end', '3. Third']] });
  const line = async (n, i) => ({ ...(await pdf.page('a', n)).lines[i], page: n });
  const one = await cropLines({ file: 'a', lines: [await line(1, 0), await line(1, 1)], ...pdf });
  assert.equal(one.length, 1);
  assert.ok(one[0].rect[1] <= 50 && one[0].rect[3] > 100 && one[0].rect[3] <= 134, 'keeps the gap where a figure would be, and stops before question 2');
  const two = await cropLines({ file: 'a', lines: [await line(1, 2), await line(2, 0)], ...pdf });
  assert.deepEqual(two.map((x) => x.page), [1, 2]);
});

const FILES = {
  'M1/files/Lecture 1.pdf': [['Lecture 1'], ['Cells are small'], ['Membranes let things in']],
  'M1/files/Lecture 2.pdf': [['Energy'], ['ATP']],
  'M1/files/Sheet 1.pdf': [['Sheet 1', '1. What is a cell?', '(a) Draw one', '2. What is ATP?']],
  'M1/files/Sheet 1 solutions.pdf': [['Solutions', '1. The smallest living unit']],
  'M1/files/Coursework 1.pdf': [['1. Explain energy']],
  'M1/files/Biology textbook.pdf': [['Contents'], ['Cells'], ['Energy']],
};
const quiz = Array.from({ length: 3 }, (_, i) => `? What is ${i}?\n+ right ${i}\n- wrong a\n- wrong b\n- wrong c\n= Because.`).join('\n\n');
const sub = (name, pages) => `SUBTOPIC: ${name}\nGOAL: Know ${name}.\nPAGES: ${pages}\nQUIZ\n${quiz}\n`;

function start(files = Object.keys(FILES), due = []) {
  const mod = { id: 'm1', code: 'M1', name: 'Made up', exam: { date: '2027-05-15' }, topics: [], files: [] };
  const setup = emptySetup();
  addFiles(mod, setup, files.map((file) => ({ file, pages: FILES[file].length })));
  for (const f of due) setup.files[f].due = true;
  const saved = { mod, setup, texts: {} };
  const carried = [];
  const engine = createEngine({
    disk: { read: async () => structuredClone({ mod: saved.mod, setup: saved.setup }), text: async (_c, f) => saved.texts[f] || '', write: async (_c, w) => { saved.mod = w.mod; saved.setup = w.setup; Object.assign(saved.texts, w.texts); } },
    pdf: paper(FILES), maths: mathsProblems, guide: async () => guide, changed: (_c, carry) => { carried.push(...carry); },
  });
  return { engine, saved, carried };
}
const NOTES = `SKIP: F1 1\nTOPIC: Cells\n${sub('Small cells', 'F1 2')}${sub('Membranes', 'F1 3')}TOPIC: Energy\n${sub('ATP', 'F2 1-2')}`;

// Answers any part of the made-up module the way an AI should.
function answer(step) {
  const say = {
    notes: NOTES,
    textbook: 'SUBTOPIC: t01-01\nPAGES: F1 2\nSUBTOPIC: t02-01\nPAGES: F1 3\n',
    questions: /Coursework/.test(step.title) ? 'QUESTION: 1\nSUBTOPIC: t02-01\nLINES: Q1\nTEXT:\nExplain energy\n'
      : 'SKIP: Q1\nQUESTION: 1\nSUBTOPIC: t01-01\nLINES: Q2-Q3\nSOLUTION: S2\nTEXT:\nWhat is a cell? (a) Draw one\nOFFICIAL:\nThe smallest living unit\nQUESTION: 2\nSUBTOPIC: t02-01\nLINES: Q4\nSOLUTION: none\nTEXT:\nWhat is ATP?\nANSWER:\nEnergy: $\\frac{1}{2}$\nCHECK: question 2 was blurry\n',
  }[step.type];
  return `\`\`\`text\nREPLY: ${step.code}\n${say}END\n\`\`\``;
}

test('a whole module is set up part by part, and passes the same check as one made by hand', async () => {
  const { engine, saved, carried } = start(undefined, ['M1/files/Coursework 1.pdf']);
  assert.deepEqual(saved.mod.topics.map((t) => t.id), ['b-lecture-1', 'b-lecture-2'], 'there is something to study before any AI');
  assert.deepEqual(problems(saved.mod, (f) => FILES[f].length), []);
  const types = [];
  for (let i = 0; i < 10; i += 1) {
    const step = await engine.next('M1');
    if (step.done) break;
    types.push(step.type);
    assert.ok(step.prompt.includes(`REPLY: ${step.code}`) && !step.prompt.includes('undefined'));
    if (/Coursework/.test(step.title)) assert.ok(step.prompt.includes('STILL COUNTS'));
    const got = await engine.save('M1', answer(step));
    assert.deepEqual([got.ok, got.problems], [true, undefined], step.title);
  }
  assert.deepEqual(types, ['notes', 'textbook', 'questions', 'questions']);
  const { mod, texts, setup } = saved;
  assert.deepEqual(problems(mod, (f) => FILES[f].length, (f) => texts[f.replace(/^M1\//, '')] ?? null), []);
  assert.deepEqual(mod.topics.map((t) => [t.id, t.subtopics.map((s) => s.id)]), [['t01', ['t01-01', 't01-02']], ['t02', ['t02-01']]]);
  assert.deepEqual(carried, [{ from: 'b-lecture-1-1', to: ['t01-01', 't01-02'] }, { from: 'b-lecture-2-1', to: ['t02-01'] }]);
  assert.equal(mod.topics[0].subtopics[0].questions[0].answer[0].file, 'M1/files/Sheet 1 solutions.pdf');
  assert.deepEqual(mod.topics[1].subtopics[0].textbook, [{ file: 'M1/files/Biology textbook.pdf', pages: [3, 3] }]);
  const due = mod.topics[1].subtopics[0].questions.find((q) => /oursework/.test(q.id));
  assert.ok(due.unanswered && !/Answer/.test(texts[`questions/${due.id}.md`]));
  assert.ok(setup.checks.some((c) => c.text === 'question 2 was blurry'));

  // Once it has been handed in, an answer is wanted after all.
  await engine.edit('M1', (now) => { now.setup.files['M1/files/Coursework 1.pdf'].due = false; });
  const last = await engine.next('M1');
  assert.equal(last.type, 'answers');
  assert.ok((await engine.save('M1', `REPLY: ${last.code}\nQUESTION: 1\nANSWER:\nIt is **ATP**.\nEND`)).progress.done);
  assert.ok(saved.texts[`questions/${due.id}.md`].includes('Explain energy') && saved.texts[`questions/${due.id}.md`].includes('**ATP**'));
});

test('mistakes are named, and nothing is saved', async () => {
  const { engine, saved } = start(['M1/files/Lecture 1.pdf']);
  const { code } = await engine.next('M1');
  const before = JSON.stringify(saved);
  const wrong = async (body, ...expected) => {
    const got = await engine.save('M1', body);
    assert.equal(got.ok, false);
    for (const e of expected) assert.ok(got.problems.some((p) => p.includes(e)), `${e} in ${got.problems.join(' | ')}`);
    assert.ok(fixPrompt(got.problems, code).includes(got.problems[0]));
  };
  await wrong('Here are your topics!', 'must be one code block');
  await wrong('REPLY: zzzz\nEND', 'different part');
  await wrong(`REPLY: ${code}\nTOPIC: A\n${sub('B', 'F1 2-9')}`, 'before its END', 'outside the pages');
  await wrong(`REPLY: ${code}\nTOPIC: A\n${sub('B', 'F1 2')}END`, '2 pages not used or skipped: 1, 3');
  await wrong(`REPLY: ${code}\nTOPIC: A\n${sub('B', 'F1 1-3').replace('- wrong a', '+ wrong a').replace('What is 1', 'What is $\\nope{1}$')}END`, '2 right choices', 'quiz question 2');
  assert.equal(JSON.stringify(saved), before);
});

test('a forgotten question is noticed, and an answer to work that still counts is refused', async () => {
  const { engine } = start(['M1/files/Lecture 1.pdf', 'M1/files/Sheet 1.pdf', 'M1/files/Coursework 1.pdf'], ['M1/files/Coursework 1.pdf']);
  const notes = await engine.next('M1');
  assert.ok((await engine.save('M1', `REPLY: ${notes.code}\nSKIP: F1 1\nTOPIC: Cells\n${sub('A', 'F1 2-3')}END`)).ok);
  const due = await engine.next('M1');
  const one = 'QUESTION: 1\nSUBTOPIC: t01-01\nLINES: Q1\nTEXT:\nx\n';
  assert.ok((await engine.save('M1', `REPLY: ${due.code}\n${one}ANSWER:\ny\nEND`)).problems[0].includes('still counts'));
  assert.ok((await engine.save('M1', `REPLY: ${due.code}\n${one}END`)).ok);
  const sheet = await engine.next('M1');
  const got = await engine.save('M1', `REPLY: ${sheet.code}\nSKIP: Q1\nQUESTION: 1\nSUBTOPIC: t01-01\nLINES: Q2-Q3\nTEXT:\nx\nANSWER:\ny\nEND`);
  assert.ok(got.problems[0].includes('Q4') && got.problems[0].includes('What is ATP'));
});

test('a sheet whose name has no Latin letters still gives its questions names a file can have', async () => {
  FILES['M1/files/Упражнения.pdf'] = [['1. Explain energy']];
  const { engine, saved } = start(['M1/files/Lecture 1.pdf', 'M1/files/Упражнения.pdf']);
  await engine.edit('M1', ({ mod, setup }) => { setup.files['M1/files/Упражнения.pdf'].kind = 'sheet'; arrange(mod, setup); });
  const notes = await engine.next('M1');
  await engine.save('M1', `REPLY: ${notes.code}\nSKIP: F1 1\nTOPIC: Cells\n${sub('A', 'F1 2-3')}END`);
  const sheet = await engine.next('M1');
  assert.ok((await engine.save('M1', `REPLY: ${sheet.code}\nQUESTION: 1\nSUBTOPIC: t01-01\nLINES: Q1\nTEXT:\nExplain energy\nANSWER:\ny\nEND`)).ok);
  assert.deepEqual(Object.keys(saved.texts).filter((f) => f.startsWith('questions/')), ['questions/sheet-1.md']);
});

test('files added later only add to the module', async () => {
  const { engine, saved } = start(['M1/files/Lecture 1.pdf']);
  const a = await engine.next('M1');
  await engine.save('M1', `REPLY: ${a.code}\nSKIP: F1 1\nTOPIC: Cells\n${sub('A', 'F1 2-3')}END`);
  const before = structuredClone(saved.mod.topics[0]);
  await engine.edit('M1', ({ mod, setup }) => addFiles(mod, setup, [{ file: 'M1/files/Lecture 2.pdf', pages: 2 }]));
  const b = await engine.next('M1');
  assert.ok(b.prompt.includes('t01-01 A') && !b.prompt.includes('Membranes let'));
  await engine.save('M1', `REPLY: ${b.code}\nTOPIC: Energy\n${sub('ATP', 'F1 1-2')}END`);
  assert.deepEqual(saved.mod.topics[0], before);
  assert.equal(saved.mod.topics[1].id, 't02');
});

test('a module from before keeps its topics and file groups when a file is added', () => {
  const mod = { id: 'old', code: 'OLD', topics: [{ id: 't01', name: 'Kept', subtopics: [{ id: 't01-01', name: 'Kept', notes: [], textbook: [], questions: [{ id: 'B1.2' }] }] }], files: [{ name: 'Week notes', files: [{ name: 'One', file: 'OLD/1.pdf', contents: [1] }] }] };
  const before = structuredClone(mod);
  addFiles(mod, emptySetup(), [{ file: 'OLD/files/Lecture 9.pdf', pages: 4 }]);
  assert.deepEqual([mod.topics[0], mod.files[0]], [before.topics[0], before.files[0]]);
  assert.equal(mod.topics[1].basic, 'OLD/files/Lecture 9.pdf');
});

test('the instructions cover every part, and their examples are in the form they teach', () => {
  const parts = readGuide(guide);
  for (const name of ['about', 'always', 'due', 'later', ...['notes', 'textbook', 'questions', 'solutions', 'answers'].flatMap((x) => [x, `example ${x}`])]) assert.ok(parts[name], name);
  for (const [name, text] of Object.entries(parts)) if (name.startsWith('example')) assert.deepEqual([readReply(text)[0].key, readReply(text).at(-1).key], ['REPLY', 'END']);
});

test('ChatGPT carries on to the end, puts mistakes right, and stops when it is stuck', async () => {
  const { engine, saved } = start(['M1/files/Lecture 1.pdf', 'M1/files/Lecture 2.pdf', 'M1/files/Sheet 1.pdf', 'M1/files/Sheet 1 solutions.pdf']);
  const asked = [];
  let busy = 1;
  const ask = async ({ messages }) => {
    asked.push(messages.length);
    if (busy-- > 0) return { ok: false, why: 'busy' };
    if (asked.length === 2) return { ok: true, text: 'Sorry, what?' };
    return { ok: true, text: answer(await engine.next('M1')) };
  };
  const runner = createRunner({ engine, ask, picture: async () => 'jpeg', sleep: async () => {} });
  await runner.start('M1');
  assert.deepEqual([runner.state.done, runner.state.why, runner.state.busy], [true, null, false]);
  assert.deepEqual(asked, [1, 1, 3, 1]);
  assert.equal(saved.mod.topics.length, 2);

  const stuck = createRunner({ engine: start(['M1/files/Lecture 1.pdf']).engine, ask: async () => ({ ok: true, text: 'no' }), picture: async () => 'x' });
  await stuck.start('M1');
  assert.deepEqual([stuck.state.why, stuck.state.done], ['stuck', false]);
  const limit = createRunner({ engine: start(['M1/files/Lecture 1.pdf']).engine, ask: async () => ({ ok: false, why: 'limit' }), picture: async () => 'x' });
  await limit.start('M1');
  assert.equal(limit.state.why, 'limit');
});

test('Claude is told what to do at every turn', async () => {
  const { engine, saved } = start(['M1/files/Lecture 1.pdf', 'M1/files/Lecture 2.pdf']);
  const list = async () => [{ code: 'M1', name: 'Made up', progress: { percent: 0, done: false }, paths: ['M1/files/Lecture 1.pdf'] }];
  const say = createAnswers({ engine, list, picture: async (f, n) => `${f}#${n}` });
  assert.ok((await say('list_modules')).content[0].text.includes('M1 (Made up)'));
  const part = await say('next_part', { module: 'made up' });
  const code = /REPLY: (\w{4})\nand its last/.exec(part.content[0].text)[1];
  const bad = await say('save_part', { module: 'M1', reply: 'hello' });
  assert.ok(bad.isError && bad.content[0].text.includes(code));
  assert.ok(!(await say('save_part', { module: 'M1', reply: `REPLY: ${code}\n${NOTES}END` })).isError);
  assert.equal(saved.mod.topics[0].id, 't01');
  assert.deepEqual((await say('look_at_page', { module: 'M1', file: 'lecture 1.pdf', page: 2 })).content[0].data, 'M1/files/Lecture 1.pdf#2');
  assert.ok((await say('look_at_page', { module: 'M1', file: '../../secret.pdf', page: 1 })).isError);
  assert.ok((await say('next_part', { module: 'XX9' })).isError);
});

test('Claude can add what it downloaded, by name, and nothing else', async () => {
  const { engine } = start(['M1/files/Lecture 1.pdf']);
  const brought = [];
  const say = createAnswers({
    engine, picture: async () => '', list: async () => [{ code: 'M1', name: '', progress: {}, paths: [] }],
    arrived: async () => [{ name: 'Week 1.pdf', path: '/d/Week 1.pdf' }, { name: 'private.pdf', path: '/d/private.pdf' }],
    bring: async (code, paths) => { brought.push([code, paths]); return { added: [1], same: 0, skipped: ['x/slides.pptx'] }; },
  });
  const got = await say('add_downloads', { module: 'M1', files: ['week 1.pdf', '/etc/gone.pdf'] });
  assert.deepEqual(brought, [['M1', ['/d/Week 1.pdf']]]);
  assert.ok(['Added 1', 'slides.pptx', 'gone.pdf'].every((t) => got.content[0].text.includes(t)));
  assert.ok((await say('add_downloads', { module: 'M1', files: ['../../x'] })).isError);
});
