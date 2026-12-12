import test from 'node:test';
import assert from 'node:assert/strict';
import { countdown, daysUntil, validDate } from '../app/js/dates.js';

test('counts calendar days, not hours', () => {
  assert.equal(daysUntil('2027-05-15', new Date(2027, 4, 14, 23, 59)), 1);
  assert.equal(daysUntil('2027-05-15', new Date(2027, 4, 14, 0, 1)), 1);
  assert.equal(daysUntil('2027-05-15', new Date(2026, 11, 26, 17)), 140);
});

test('words for the countdown', () => {
  const now = new Date(2027, 4, 15, 9);
  assert.equal(countdown('2027-05-15', now), 'Today');
  assert.equal(countdown('2027-05-16', now), '1 day');
  assert.equal(countdown('2027-05-14', now), 'Exam done');
});

test('rejects dates that do not exist', () => {
  assert.equal(validDate('2027-05-15'), true);
  assert.equal(validDate('2027-02-30'), false);
  assert.equal(validDate(''), false);
});
