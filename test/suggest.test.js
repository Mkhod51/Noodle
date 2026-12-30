import test from 'node:test';
import assert from 'node:assert/strict';
import { createProgress } from '../app/js/progress.js';
import { pace, questionOfTheDay, revisit } from '../app/js/suggest.js';

const q = (id, tall = 100) => ({ id, question: [{ rect: [0, 0, 500, tall] }] });
const mod = { id: 'cs', subtopics: [
  { id: 'a', questions: [q('a1'), q('a2', 900)] },
  { id: 'b', questions: [q('b1')] },
  { id: 'c', questions: [] },
  { id: 'd', questions: [q('d1')] },
] };
const progress = (data) => createProgress(data, () => {});

test('revisit puts the weakest first, then ticked subtopics with questions left', () => {
  const p = progress({ done: { 'cs/a': true, 'cs/c': true }, confidence: { 'cs/b': 2, 'cs/d': 1, 'cs/c': 4 } });
  assert.deepEqual(revisit([mod], p).map((x) => [x.sub.id, x.why]), [['d', 'Lost'], ['b', 'Shaky'], ['a', '2 questions left']]);
  assert.deepEqual(revisit([mod], progress({})), []);
  p.toggleSkipped(mod, mod.subtopics[3]);
  assert.deepEqual(revisit([mod], p).map((x) => x.sub.id), ['b', 'a']);
});

test('labelled questions come before subtopics, shaky ones first, and wait while their subtopic is skipped', () => {
  const p = progress({ labels: { 'cs/a2': 'revisit', 'cs/d1': 'shaky' }, answered: { 'cs/a2': true }, confidence: { 'cs/b': 1 } });
  const list = () => revisit([mod], p).map((x) => [x.sub.id, x.q?.id, x.why]);
  assert.deepEqual(list(), [['d', 'd1', 'Shaky'], ['a', 'a2', 'Needs revisiting'], ['b', undefined, 'Lost']]);
  p.toggleSkipped(mod, mod.subtopics[3]);
  assert.deepEqual(list(), [['a', 'a2', 'Needs revisiting'], ['b', undefined, 'Lost']]);
});

test('the question of the day comes from ticked subtopics', () => {
  assert.equal(questionOfTheDay([mod], progress({}), null, '2027-01-04'), null);
  const p = progress({ done: { 'cs/a': true } });
  for (let d = 10; d < 30; d++) assert.equal(questionOfTheDay([mod], p, null, `2027-01-${d}`).q.id, 'a1'); // a2 is too tall
});

test('undone questions come first, then done ones once they run out', () => {
  const p = progress({ done: { 'cs/a': true, 'cs/b': true }, answered: { 'cs/a1': true } });
  for (let d = 10; d < 30; d++) assert.equal(questionOfTheDay([mod], p, null, `2027-01-${d}`).q.id, 'b1');
  const all = progress({ done: { 'cs/b': true }, answered: { 'cs/b1': true } });
  assert.equal(questionOfTheDay([mod], all, null, '2027-01-04').q.id, 'b1');
});

test("today's question stays after it is done, and changes tomorrow", () => {
  const p = progress({ done: { 'cs/b': true }, answered: { 'cs/d1': true } });
  const saved = { day: '2027-01-04', mod: 'cs', q: 'd1' };
  assert.equal(questionOfTheDay([mod], p, saved, '2027-01-04').q.id, 'd1');
  assert.equal(questionOfTheDay([mod], p, saved, '2027-01-05').q.id, 'b1');
  assert.equal(questionOfTheDay([mod], p, { ...saved, q: 'gone' }, '2027-01-04').q.id, 'b1');
});

test('exam pace', () => {
  assert.equal(pace(91, 140), '91 subtopics left, about 5 a week');
  assert.equal(pace(10, 4), '10 subtopics left, about 3 a day');
  assert.equal(pace(1, 1), '1 subtopic left, about 1 a day');
  assert.equal(pace(0, 30), 'Every subtopic ticked');
  assert.equal(pace(5, 0), null);
  assert.equal(pace(5, -3), null);
});
