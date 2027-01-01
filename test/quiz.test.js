import test from 'node:test';
import assert from 'node:assert/strict';
import { parseQuiz } from '../app/js/quiz.js';
import { quizProblems } from '../scripts/check-modules.js';

const file = `? What is $1 + 1$?
+ $2$
- $1$
- $3$
- $11$
= Count on
from one.

? Which is even?
+ 4
- 5
- 7
= It is $2 \\times 2$.
`;

test('a quiz file splits into questions, choices and reasons', () => {
  const [one, two] = parseQuiz(file);
  assert.equal(one.ask, 'What is $1 + 1$?');
  assert.equal(one.why, 'Count on\nfrom one.');
  assert.deepEqual(one.choices.map((c) => c.text).sort(), ['$1$', '$11$', '$2$', '$3$']);
  assert.deepEqual(one.choices.filter((c) => c.right).map((c) => c.text), ['$2$']);
  assert.equal(two.choices.length, 3);
  assert.deepEqual(parseQuiz(''), []);
});

test('choices are mixed, but always the same way for the same question', () => {
  assert.deepEqual(parseQuiz(file), parseQuiz(file));
  const places = new Set();
  for (let i = 0; i < 60; i++) places.add(parseQuiz(`? Question ${i}\n+ a\n- b\n- c\n- d\n= x`)[0].choices.findIndex((c) => c.right));
  assert.equal(places.size, 4);
});

test('the checker reports quizzes that are missing or incomplete', () => {
  assert.deepEqual(quizProblems(file), []);
  assert.deepEqual(quizProblems(null), ['has no quiz']);
  assert.deepEqual(quizProblems('nothing'), ['has an empty quiz']);
  assert.deepEqual(quizProblems('\n'), []);
  assert.match(quizProblems('? a\n+ 1\n+ 2\n- 3\n= x')[0], /exactly one/);
  assert.match(quizProblems('? a\n+ 1\n- 1\n- 3\n= x')[0], /twice/);
  assert.match(quizProblems('? a\n+ 1\n- 2\n- 3')[0], /why/);
  assert.match(quizProblems('? $\\nope$\n+ 1\n- 2\n- 3\n= x')[0], /cannot be shown/);
});
