import test from 'node:test';
import assert from 'node:assert/strict';
import { createProgress } from '../app/js/progress.js';
import { prepare, neighbour } from '../app/js/modules.js';

const sub = (id, extra = {}) => ({ id, name: id, questions: [], ...extra });
const mod = (id = 'm') => prepare({ id, exam: { date: '2027-05-15', placeholder: true }, topics: [
  { id: 't1', subtopics: [sub('a'), sub('b')] },
  { id: 't2', subtopics: [sub('c'), sub('d'), sub('x', { optional: true })] },
] });
const setup = (data = {}) => { const saves = []; return { saves, p: createProgress(data, (k, v) => saves.push([k, structuredClone(v)])) }; };

test('percent counts ticked subtopics and leaves optional ones out', () => {
  const { p } = setup();
  const m = mod();
  assert.equal(p.module(m).percent, 0);
  p.toggleDone(m, m.subtopics[0]);
  p.toggleDone(m, m.subtopics[4]);
  assert.deepEqual(p.module(m), { done: 1, total: 4, percent: 25 });
});

test('ticks are saved, undone, and kept apart between modules', () => {
  const { p, saves } = setup();
  const one = mod('one');
  const two = mod('two');
  assert.equal(p.toggleDone(one, one.subtopics[0]), true);
  assert.equal(p.isDone(two, two.subtopics[0]), false);
  assert.deepEqual(saves.at(-1), ['done', { 'one/a': true }]);
  assert.equal(p.toggleDone(one, one.subtopics[0]), false);
  assert.deepEqual(saves.at(-1), ['done', {}]);
});

test('next is the first unticked subtopic, or nothing when all are ticked', () => {
  const m = mod();
  const { p } = setup({ done: { 'm/a': true, 'm/c': true } });
  assert.equal(p.next(m).id, 'b');
  p.toggleDone(m, m.subtopics[1]);
  p.toggleDone(m, m.subtopics[3]);
  assert.equal(p.next(m), null);
});

test('confidence is 1 to 4, averages rated subtopics, and clears when chosen again', () => {
  const m = mod();
  const { p } = setup();
  assert.equal(p.averageConfidence(m), null);
  p.setConfidence(m, m.subtopics[0], 1);
  p.setConfidence(m, m.subtopics[1], 4);
  assert.deepEqual(p.averageConfidence(m), { average: 2.5, rated: 2 });
  assert.equal(p.setConfidence(m, m.subtopics[0], 1), 0);
  assert.equal(p.averageConfidence(m).rated, 1);
});

test('the exam date is a placeholder until it is set, and can be cleared', () => {
  const m = mod();
  const { p } = setup();
  assert.deepEqual(p.exam(m), { date: '2027-05-15', placeholder: true });
  p.setExam(m, '2027-05-20');
  assert.deepEqual(p.exam(m), { date: '2027-05-20', placeholder: false });
  p.setExam(m, null);
  assert.equal(p.exam(m).placeholder, true);
});

test('neighbours cross from one topic to the next and stop at the ends', () => {
  const m = mod();
  assert.equal(neighbour(m, m.subtopics[1], 1).id, 'c');
  assert.equal(neighbour(m, m.subtopics[0], -1), null);
});

test('questions are counted for a subtopic and a module, optional ones included', () => {
  const m = mod();
  m.subtopics[0].questions = [{ id: 'q1' }, { id: 'q2' }];
  m.subtopics[4].questions = [{ id: 'q3' }, { id: 'q4' }];
  const { p } = setup({ answered: { 'm/q1': true, 'other/q2': true } });
  assert.deepEqual(p.questions(m, [m.subtopics[0]]), { done: 1, total: 2, percent: 50 });
  assert.deepEqual(p.questions(m), { done: 1, total: 4, percent: 25 });
  assert.equal(p.questions(m, [m.subtopics[1]]).total, 0);
});

test('a question has one label at a time, kept apart from its tick, and choosing it again clears it', () => {
  const m = mod();
  const q = { id: 'q1' };
  m.subtopics[0].questions = [q];
  const { p, saves } = setup();
  assert.equal(p.label(m, q), null);
  assert.equal(p.setLabel(m, q, 'shaky'), 'shaky');
  assert.deepEqual(saves.at(-1), ['labels', { 'm/q1': 'shaky' }]);
  p.toggleAnswered(m, q);
  assert.equal(p.label(m, q), 'shaky');
  assert.equal(p.setLabel(m, q, 'revisit'), 'revisit');
  assert.equal(p.label(mod('other'), q), null);
  assert.equal(p.setLabel(m, q, 'revisit'), null);
  assert.deepEqual(saves.at(-1), ['labels', {}]);
});

test('skipped subtopics are passed over, still count as left, and stop being skipped once ticked', () => {
  const { p, saves } = setup({ done: { 'm/a': true } });
  const m = mod();
  const [, b, c, d] = m.subtopics;
  assert.equal(p.toggleSkipped(m, b), true);
  assert.deepEqual(saves.at(-1), ['skipped', { 'm/b': true }]);
  assert.equal(p.next(m), c);
  assert.deepEqual(p.module(m), { done: 1, total: 4, percent: 25 });
  assert.equal(p.skippedIn(m), 1);
  assert.equal(p.skippedIn(m, [c, d]), 0);
  p.toggleDone(m, b);
  assert.equal(p.isSkipped(m, b), false);
  assert.deepEqual(saves.at(-1), ['skipped', {}]);
  p.toggleSkipped(m, c);
  p.toggleSkipped(m, d);
  assert.equal(p.next(m), null);
  assert.equal(p.toggleSkipped(m, c), false);
  assert.equal(p.next(m), c);
});

test('ticking a subtopic that better ones have replaced ticks all of them, and counts once', () => {
  const log = [];
  const saves = [];
  const p = createProgress({ confidence: { 'm/old': 2 } }, (k, v) => saves.push([k, structuredClone(v)]), (...what) => log.push(what));
  const m = mod();
  p.carry(m, { from: 'old', to: ['a', 'b'] });
  assert.deepEqual(saves.at(-1), ['confidence', { 'm/a': 2, 'm/b': 2 }]);
  // A page that is still open on the old one.
  const old = sub('old');
  assert.equal(p.confidence(m, old), 2);
  assert.equal(p.toggleDone(m, old), true);
  assert.deepEqual([saves.at(-1), log], [['done', { 'm/a': true, 'm/b': true }], [['sub:m/a', true]]]);
  assert.equal(p.isDone(m, old), true);
  assert.equal(p.setConfidence(m, old, 4), 4);
  assert.deepEqual([p.confidence(m, m.subtopics[0]), p.confidence(m, m.subtopics[1])], [4, 4]);
  assert.equal(p.toggleDone(m, old), false);
  assert.deepEqual(saves.at(-1), ['done', {}]);
});

test('what is saved for a module is found by its id, whether the module is here or not', () => {
  const { p } = setup({ done: { 'aa1/t01-01': true }, labels: { 'bb2/q1': 'shaky', 'aa1/q1': 'shaky' }, exams: { cc3: '2027-05-01' } });
  assert.deepEqual(p.used().sort(), ['aa1', 'bb2', 'cc3']);
});
