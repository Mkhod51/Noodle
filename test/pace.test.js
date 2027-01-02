// How long setting up has left. Every file in here is made up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { after, checkingOf, createCount, createPace, planOf, sayLeft } from '../app/js/setup/pace.js';

const sub = (id, file, questions = []) => ({ id, name: id, notes: [{ file, pages: [1, 2] }], textbook: [], questions });
const q = (id, file, more) => ({ id, source: id, question: [{ file, page: 1, rect: [] }], ...more });

test('a faster or slower Mac is noticed, and sleeping isn’t counted', () => {
  let saved = null;
  const pace = createPace({}, (now) => { saved = JSON.parse(JSON.stringify(now)); });
  assert.equal(pace.knows(), false);
  const usual = pace.time({ answer: 1 });
  for (let k = 0; k < 4; k += 1) pace.saw('quiz', 32);
  assert.ok(pace.knows());
  assert.equal(pace.time({ quiz: 2 }), 64);
  // Twice as slow at quizzes, so answers are expected to be as well.
  assert.equal(pace.time({ answer: 1 }), usual * 2);
  pace.saw('quiz', 9000);
  pace.saw(undefined, 50);
  assert.equal(createPace(saved).time({ quiz: 1 }), 32);
  for (let k = 0; k < 200; k += 1) pace.saw('quiz', 8);
  assert.ok(pace.time({ quiz: 1 }) < 9);
  // Something with no time of its own, such as carrying on after a sum was put right, doesn't spoil the rest.
  assert.equal(pace.time({ quiz: 1, more: 2 }), pace.time({ quiz: 1 }));
});

test('what is left comes from the files, and from what earlier ones turned into', () => {
  const setup = { files: { 'M/a.pdf': { kind: 'notes', pages: 10, read: 10 }, 'M/b.pdf': { kind: 'notes', pages: 20 }, 'M/s1.pdf': { kind: 'sheet', pages: 2, read: 2 }, 'M/s2.pdf': { kind: 'sheet', pages: 3 }, 'M/x.pdf': { kind: 'other', pages: 90 } } };
  const mod = { topics: [{ id: 't', subtopics: [sub('t-1', 'M/a.pdf', [q('1', 'M/s1.pdf'), q('2', 'M/s1.pdf', { unanswered: true })]), sub('t-2', 'M/a.pdf', [q('3', 'M/s1.pdf'), q('4', 'M/s1.pdf')])] }] };
  const { done, left } = planOf(mod, setup);
  // Five pages a subtopic so far, and two questions a page.
  assert.deepEqual([done.name, left.name, left.pick, left.answer, done.answer, left.page], [2, 4, 6, 7, 3, undefined]);
  // A sheet to hand in gets no answers, and a scan is read from pictures and not typed out.
  const due = { files: { ...setup.files, 'M/s2.pdf': { kind: 'sheet', pages: 3, due: true } } };
  assert.equal(planOf(mod, due).left.answer, 1);
  const scans = planOf(mod, setup, (f) => f === 'M/s2.pdf');
  assert.deepEqual([scans.left.page, scans.left.typed], [3, undefined]);
  // Looking ahead found six parts in the second lecture, and seven questions on the second sheet, two with their answers.
  const seen = planOf(mod, setup, undefined, (f) => ({ 'M/b.pdf': { parts: 6 }, 'M/s2.pdf': { questions: 7, solved: 2 } })[f]);
  assert.deepEqual([seen.left.name, seen.left.pick, seen.left.answer, seen.left.typed], [6, 7, 6, 9]);
  const on = after({ done, left }, { name: 1, pick: 50 });
  assert.ok(on.left.name === 3 && on.left.pick > 0 && on.left.pick < 1);
  assert.equal(left.name, 4);
  // A file of answers to only some of the questions, one of them with no working.
  const pair = { files: { 'M/s3.pdf': { kind: 'sheet', pages: 1 }, 'M/s3 solutions.pdf': { kind: 'solutions', pages: 1, of: 'M/s3.pdf' } } };
  const some = planOf({ topics: [] }, pair, undefined, (f) => ({ 'M/s3.pdf': { questions: 6, solved: 0 }, 'M/s3 solutions.pdf': { solved: 4, brief: 1 } })[f]).left;
  assert.deepEqual([some.typed, Number(some.answer.toFixed(1))], [10, 3.3]);
  assert.deepEqual(planOf({ topics: [] }, { files: {} }), { done: {}, left: {} });
  assert.deepEqual(checkingOf([{ kind: 'answer' }, { kind: 'answer' }]), { answer: 2.8, think: 0.3, same: 3 });
});

test('counted things are timed after a slow first one, and said in round numbers', () => {
  let now = 0;
  const count = createCount(() => now);
  assert.equal(count(0, 10), null);
  now = 30000;
  assert.equal(count(1, 10), null);
  now = 34000;
  assert.equal(count(3, 10), 14);
  assert.equal(sayLeft(null), 'Working out how long this will take');
  assert.equal(sayLeft(14), 'Less than a minute left');
  assert.equal(sayLeft(8 * 60), 'About 8 minutes left');
  assert.equal(sayLeft(43 * 60), 'About 40 minutes left');
  assert.equal(sayLeft(3.1 * 3600), 'About 3 hours left');
});
