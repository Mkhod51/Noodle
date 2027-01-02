import test from 'node:test';
import assert from 'node:assert/strict';
import { lostBy, marksIn, numbered, papersOf, rubric, total } from '../app/js/paper.js';

const at = (page, top, bottom, file = 'M/Past papers/Mock.pdf') => [{ file, page, rect: [50, top, 500, bottom] }];
const q = (id, source, question) => ({ id, source, question });
const tools = { id: 't1', name: 'Tools' };
const pans = { id: 't2', name: 'Pans' };
const spoons = { name: 'Spoons', topic: tools, questions: [q('a', 'Mock, question 2(b), 5 marks', at(3, 300, 400)), q('c', 'Mock, question 1, 8 marks', at(2, 100, 400)), q('s', 'Sheet 1, question 1', at(1, 1, 2, 'M/Sheets/Sheet 1.pdf'))] };
const lids = { name: 'Lids', topic: pans, questions: [q('b', 'Mock, question 2(a)', at(3, 100, 250)), q('d', 'Mock, question 10(a)(i), 2 marks and (b), 3 marks', at(5, 10, 90))] };
const mod = { subtopics: [spoons, lids], files: [{ name: 'Sheets', files: [{ name: 'Sheet 1', file: 'M/Sheets/Sheet 1.pdf' }] }, { name: 'Past papers', files: [{ name: 'Mock', file: 'M/Past papers/Mock.pdf' }, { name: 'Empty', file: 'M/Past papers/Empty.pdf' }] }] };
const textOf = async () => ({ question: 'Say which lid fits. [3 marks]\nSay why. [4 marks]' });

test('a paper is put back together from the subtopics its questions are kept under', async () => {
  const papers = papersOf(mod);
  assert.deepEqual(papers.map((p) => p.name), ['Mock']);
  const list = await numbered(papers[0], textOf);
  assert.deepEqual(list.map((n) => [n.name, n.of, n.parts.map((p) => p.q.id)]), [['Question 1', 8, ['c']], ['Question 2', 12, ['b', 'a']], ['Question 10', 5, ['d']]]);
  assert.deepEqual(list[1].parts.map((p) => p.only), ['(a)', '(b)']);
  assert.deepEqual(list[1].crops.map((c) => c.rect[1]), [100, 300]);
});

test('parts cut out as one picture show it once', async () => {
  const same = { name: 'x', file: 'f', questions: [{ q: q('1', 'Mock, question 1(a)', at(1, 10, 90)), sub: spoons }, { q: q('2', 'Mock, question 1(b)', at(1, 10, 90)), sub: lids }] };
  const [one] = await numbered(same, async () => ({ question: 'No marks here.' }));
  assert.equal(one.crops.length, 1);
  assert.equal(one.of, 20);
});

test('marks are read from a question, and a total isn’t counted twice', () => {
  assert.equal(marksIn('Do it. [5 marks]\nAgain. (3 marks)'), 8);
  assert.equal(marksIn('Do all of it. [8 marks]\n(a) One. [5]\n(b) Two. [3]'), 8);
  assert.equal(marksIn('Let $x = a[3]$ and see [2] for more.'), 0);
});

test('the front of a paper says how long there is and how many to answer', () => {
  assert.deepEqual(rubric('Time allowed: 1 hour 30 minutes. Answer THREE questions.'), { minutes: 90, answer: 3, rule: 'Answer THREE questions' });
  assert.equal(rubric('Time allowed: 2 hours plus 15 minutes reading time.').minutes, 120);
  assert.equal(rubric('Answer ONE question from Section A and TWO questions from Section B.').answer, 3);
  assert.equal(rubric('Answer all 4 questions.').answer, null);
  assert.deepEqual(rubric(''), { minutes: null, answer: null, rule: '' });
});

test('only as many questions count as the paper asks for, in the order they come', async () => {
  const list = await numbered(papersOf(mod)[0], textOf);
  const marks = { c: { of: 8, got: 0, tried: false }, b: { of: 7, got: 6, tried: true }, a: { of: 5, got: 5, tried: true }, d: { of: 5, got: 1, tried: true } };
  assert.deepEqual({ ...total(list, marks, 2), counted: undefined }, { got: 12, of: 17, counted: undefined });
  assert.deepEqual(total(list, marks, null).of, 25);
  const lost = lostBy(list, marks);
  assert.deepEqual(lost.map((t) => [t.topic.name, t.lost, t.subs.map((s) => s.name)]), [['Tools', 8, ['Spoons']], ['Pans', 5, ['Lids']]]);
});
