import test from 'node:test';
import assert from 'node:assert/strict';
import { byWeek, lectureName, loadLectures, lessonOf, nextTo, shortDate } from '../app/js/lectures.js';

// Everything here is made up.
const list = [
  { id: 'L1', number: 1, week: 1 },
  { id: 'L2', number: 2, week: 2 },
  { id: 'L3', number: 3, week: 2, extra: true },
];

test('lectures are grouped by week, in order', () => {
  assert.deepEqual(byWeek([list[1], list[2], list[0]]), [{ week: 1, lectures: [list[0]] }, { week: 2, lectures: [list[1], list[2]] }]);
  assert.deepEqual(byWeek([]), []);
});

test('the lecture before or after, and nothing past the ends', () => {
  assert.equal(nextTo(list, 'L2', 1), list[2]);
  assert.equal(nextTo(list, 'L2', -1), list[0]);
  assert.equal(nextTo(list, 'L1', -1), null);
  assert.equal(nextTo(list, 'L3', 1), null);
  assert.equal(nextTo(list, 'L9', 1), null);
});

test('the lesson a link leads to', () => {
  assert.equal(lessonOf('https://echo360.org.uk/lesson/G_1%3Atwo/classroom?x'), 'G_1:two');
  for (const none of ['https://echo360.org.uk/home', 'nothing', undefined]) assert.equal(lessonOf(none), null);
});

test('a lecture is named by its number, a catch-up by its week', () => {
  assert.equal(lectureName(list[0]), 'Lecture 1');
  assert.equal(lectureName(list[2]), 'Catch-up, week 2');
  assert.equal(shortDate('2026-10-05'), 'Mon 5 Oct');
});

test('a module with no lectures file has none, and one added later is found', async (t) => {
  let body = null;
  t.mock.method(globalThis, 'fetch', async () => (body ? new Response(body) : new Response('', { status: 404 })));
  assert.deepEqual(await loadLectures({ code: 'XX1' }), []);
  body = JSON.stringify({ lectures: list });
  assert.deepEqual(await loadLectures({ code: 'XX1' }), list);
});
