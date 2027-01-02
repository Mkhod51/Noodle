import test from 'node:test';
import assert from 'node:assert/strict';
import { onlyFinals, reaches } from '../app/js/setup/mac/finals.js';

test('an official answer with no working is told from one with some', () => {
  for (const t of ['1. (a) $10.8\\,\\mathrm{J}$ (b) $7.34\\,\\mathrm{m}$ (c) $5.50\\,\\mathrm{m}$', '4', '(a) $x = 2$ (b) $x = 3$ or $x = 5$', '$6.0\\,\\mathrm{m\\,s^{-1}}$']) assert.ok(onlyFinals(t), t);
  for (const t of ['The tea is at the same temperature as the room, so no heat flows between them.', '$v^2 = 2gh = 2 \\times 9.81 \\times 3 = 58.9$', '```\nprint(3)\n```', '', '1. Very hot', '| a | b |\n|---|---|\n| 1 | 2 |']) assert.ok(!onlyFinals(t), t);
});

test('a worked answer is held against what the official one comes to', () => {
  const official = '(a) $36.8\\,\\mathrm{J}$, $-12.7\\,\\mathrm{J}$ (b) $4.00\\,\\mathrm{m\\,s^{-1}}$';
  assert.equal(reaches('(a) gravity does $36.79$ J and friction takes $12.74$ J. (b) $4.0\\,\\mathrm{m\\,s^{-1}}$', official), true);
  assert.equal(reaches('(a) $36.8$ J and $12.7$ J (b) $4.95\\,\\mathrm{m\\,s^{-1}}$', official), false);
  assert.equal(reaches('(a) $37$ J and $-13$ J (b) $4.0$ m/s', official), true);
  assert.equal(reaches('(a) $37$ J and $-12$ J (b) $4$ m/s', official), false);
  assert.equal(reaches('The force is $90\\,\\mathrm{kN}$.', '$9.0\\times10^{4}\\,\\mathrm{N}$'), true);
  assert.equal(reaches('$9.0 \\times 10^{3}$ N', '$9.0\\times10^{4}\\,\\mathrm{N}$'), false);
  assert.equal(reaches('60\\% of it is lost', '$0.60$'), true);
  assert.equal(reaches('so the chance is $\\frac{1}{3}$', '0.333'), true);
  // The 2 and the 1 in the names and the units are not results.
  assert.equal(reaches('$v_2 = 5\\,\\mathrm{m\\,s^{-1}}$', '$2$'), false);
  assert.equal(reaches('It is an even function', 'even'), null);
});
