import test from 'node:test';
import assert from 'node:assert/strict';
import { createProgress } from '../app/js/progress.js';
import { beenOver, makePlan, pack, questionMinutes, subMinutes, unpack } from '../app/js/plan.js';

const today = '2030-03-01';
const q = (id, marks = 5) => ({ id, source: `Sheet 1, question ${id}, ${marks} marks`, question: [{ file: 'f', page: 1, rect: [0, 0, 500, 100] }] });
const sub = (id, questions = [], more = {}) => ({ id, name: id, notes: [{ file: 'n', pages: [1, 4] }], questions, ...more });
const module_ = (id, date, subtopics) => ({ id, code: id.toUpperCase(), name: id, exam: { date }, subtopics });
const near = module_('near', '2030-03-08', [sub('a', [q('a1')]), sub('b', [q('b1')]), sub('c')]);
const far = module_('far', '2030-06-20', [sub('x', [q('x1')]), sub('y'), sub('z')]);
const over = module_('over', '2030-02-01', [sub('o')]);
const progress = (data = {}) => createProgress(data, () => {});
const ids = (plan) => plan.map((x) => x.q?.id || x.sub.id);
const spent = (plan) => plan.reduce((sum, x) => sum + x.minutes, 0);

test('the nearest exam comes first, a question follows its subtopic, and the plan fits the time', () => {
  const plan = makePlan({ modules: [far, near, over], progress: progress(), minutes: 45, today });
  assert.deepEqual(ids(plan).slice(0, 2), ['a', 'a1']);
  assert.equal(plan[0].why, 'exam in 7 days');
  for (const minutes of [10, 20, 45, 90, 240]) {
    const some = makePlan({ modules: [far, near, over], progress: progress(), minutes, today });
    assert.ok(some.length, `${minutes}`);
    assert.ok(spent(some) <= minutes, `${minutes} ${spent(some)}`);
    assert.ok(some.every((x) => x.mod !== over));
    assert.equal(new Set(ids(some)).size, some.length);
  }
});

test('about a third goes on what was shaky, and skipped things stay out', () => {
  const data = { done: { 'near/a': true }, labels: { 'near/a1': 'shaky', 'far/x1': 'revisit' }, confidence: { 'near/a': 1 } };
  const plan = makePlan({ modules: [near, far], progress: progress(data), minutes: 60, today });
  const back = plan.filter((x) => x.own && !x.part);
  assert.deepEqual(back.map((x) => x.why), ['shaky', 'you rated it lost']);
  assert.ok(spent(back) <= 20);
  const skipping = makePlan({ modules: [near, far], progress: progress({ ...data, skipped: { 'near/a': true, 'near/b': true } }), minutes: 60, today });
  assert.ok(!ids(skipping).some((id) => ['a', 'a1', 'b', 'b1'].includes(id)));
});

test('marks lost in a past paper come back, from the last time it was tried', () => {
  const result = (day, got) => ({ mod: 'near', name: 'Mock', day, marks: { a1: { of: 5, got, tried: true } } });
  const make = (results, been) => makePlan({ modules: [near], progress: progress({ done: { 'near/a': true }, answered: { 'near/a1': true } }), minutes: 45, results, been, today });
  assert.deepEqual([make([result('2030-02-27', 1)])[0].q.id, make([result('2030-02-27', 1)])[0].why], ['a1', 'you got 1 of 5']);
  assert.ok(!ids(make([result('2030-02-27', 5), result('2030-02-20', 1)])).includes('a1'));
  assert.ok(!ids(make([result('2029-12-01', 1)])).includes('a1'));
  // Gone over yesterday, so it waits.
  assert.ok(!ids(make([result('2030-02-27', 1)], { 'near/a1': '2030-02-28' })).includes('a1'));
});

test('a subtopic too long for the time is started, with a tick of its own', () => {
  const long = module_('m', '2030-04-01', [sub('big', [], { notes: [{ file: 'n', pages: [1, 30] }] })]);
  const [only] = makePlan({ modules: [long], progress: progress(), minutes: 20, today });
  assert.deepEqual([only.sub.id, only.minutes, only.part, only.own], ['big', 20, true, true]);
});

test('nothing to do gives an empty plan', () => {
  assert.deepEqual(makePlan({ modules: [over], progress: progress(), minutes: 45, today }), []);
  assert.deepEqual(makePlan({ modules: [module_('e', '2030-04-01', [sub('a')])], progress: progress({ done: { 'e/a': true } }), minutes: 45, today }), []);
});

test('a saved plan follows real ticks, and remembers what was gone over', () => {
  const p = progress({ labels: { 'near/b1': 'shaky' } });
  const items = pack(makePlan({ modules: [near], progress: p, minutes: 45, today }));
  const saved = { day: today, minutes: 45, items };
  assert.ok(unpack(saved, [near], p).every((x) => !x.done));
  p.toggleDone(near, near.subtopics[0]);
  items.find((x) => x.q === 'b1').ticked = true;
  assert.deepEqual(unpack(saved, [near], p).filter((x) => x.done).map((x) => x.q?.id || x.sub.id), ['b1', 'a']);
  assert.deepEqual(beenOver(saved, '2030-03-05'), { 'near/b1': today });
  assert.deepEqual(beenOver(saved, '2030-04-05'), {});
  assert.deepEqual(unpack({ items: [{ mod: 'gone', sub: 'a' }, { mod: 'near', sub: 'a', q: 'gone' }] }, [near], p), []);
});

test('times are guessed from marks and pages', () => {
  assert.equal(questionMinutes(q('1', 20)), 30);
  assert.equal(questionMinutes(q('1', 5)), 10);
  assert.equal(subMinutes(sub('a')), 15);
});
