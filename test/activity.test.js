import test from 'node:test';
import assert from 'node:assert/strict';
import { activityText, createActivity, strength } from '../app/js/activity.js';

const at = (y, m, d, h = 12) => () => new Date(y, m - 1, d, h);

test('ticks count on the day they happen, and unticking takes them off', () => {
  const kept = {};
  const save = (key, value) => { kept[key] = structuredClone(value); };
  createActivity(undefined, save, at(2027, 1, 4, 0)).record('sub:cs/t1', true);
  const later = createActivity(kept.activity, save, at(2027, 1, 5, 23));
  later.record('q:cs/a', true);
  later.record('q:cs/b', true);
  assert.deepEqual(later.day('2027-01-04'), { subs: 1, questions: 0, total: 1 });
  assert.deepEqual(later.day('2027-01-05'), { subs: 0, questions: 2, total: 2 });
  later.record('sub:cs/t1', false);
  assert.deepEqual(Object.keys(kept.activity), ['2027-01-05']);
});

test('ticking again moves it to the new day and never counts twice', () => {
  const activity = createActivity({ '2027-01-04': ['q:cs/a'] }, () => {}, at(2027, 1, 6));
  activity.record('q:cs/a', true);
  assert.equal(activity.day('2027-01-04').total, 0);
  assert.equal(activity.day('2027-01-06').total, 1);
});

test('unticking something from before days were kept is harmless', () => {
  const activity = createActivity(undefined, () => {}, at(2027, 1, 6));
  activity.record('sub:cs/old', false);
  assert.equal(activity.day('2027-01-06').total, 0);
});

test('weeks start on Monday, cross the new year, and leave out days to come', () => {
  const weeks = createActivity(undefined, () => {}, at(2027, 1, 6)).weeks(2); // a Wednesday
  assert.equal(weeks[0][0], '2026-12-28');
  assert.deepEqual(weeks[1], ['2027-01-04', '2027-01-05', '2027-01-06', null, null, null, null]);
  assert.equal(createActivity(undefined, () => {}, at(2027, 1, 10, 0)).weeks(1)[0][6], '2027-01-10'); // a Sunday
});

test('strength and wording', () => {
  assert.deepEqual([0, 1, 2, 3, 5, 6, 9, 10, 40].map(strength), [0, 1, 1, 2, 2, 3, 3, 4, 4]);
  assert.equal(activityText({ subs: 1, questions: 3 }), '1 subtopic and 3 questions');
  assert.equal(activityText({ subs: 0, questions: 1 }), '1 question');
  assert.equal(activityText({ subs: 0, questions: 0 }), 'Nothing');
});
