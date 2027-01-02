import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nearest, wordy } from '../app/js/setup/mac/course.js';
import * as w from '../app/js/setup/mac/writing.js';

test('a question of words is told from a sum, a proof or code', () => {
  for (const t of ['What do the two letters disagree on?', 'Why did wages rise between 1349 and 1351?', 'Which explanation did the doctors give in 1348?']) assert.ok(wordy(t), t);
  for (const t of ['What is $2^3$?', 'Work out 3 × 4.', 'Prove that every tree has a leaf.', 'What does `f(3)` give?', 'Solve x = 3y for y.']) assert.ok(!wordy(t), t);
});

test('the pages nearest to a question are kept, in their order', () => {
  const pages = ['The harbour was built in stone. '.repeat(20), 'The miller wrote of his broken mill. '.repeat(20), 'The harbour tax paid for bridges. '.repeat(20), 'Bridges fell in the flood and the miller complained. '.repeat(10)];
  const got = nearest(pages, 'What did the miller complain of?', 1400);
  assert.ok(got.startsWith('The miller wrote') && got.includes('the miller complained') && !got.includes('stone'));
  assert.equal(nearest(['One.', '', 'Two.'], 'Anything?'), 'One.\n\nTwo.');
  assert.ok(nearest(['long '.repeat(900)], 'x', 1000).length === 1000);
});

test('the pages come before the question, and only when there are some', () => {
  const q = { ask: 'Who built the harbour?', right: 'The town', wrong: ['The king', 'The miller', 'Nobody'], why: 'The town did.' };
  const text = (body) => body.messages[0].parts[0].text;
  assert.match(text(w.askCheck(q, 1, 'The town built it.')), /^PAGES\nThe town built it\.\n\nQUESTION\nWho built/);
  assert.match(text(w.askCheck(q, 1)), /^Who built/);
  assert.match(text(w.askWhy(q, 'The town built it.')), /^PAGES\n/);
  assert.match(text(w.askAnswer({ question: 'Who built it?', pages: 'The town built it.' })), /^PAGES FROM THE COURSE\nThe town/);
  assert.match(text(w.askAnswer({ question: 'Who built it?' })), /^QUESTION/);
});
