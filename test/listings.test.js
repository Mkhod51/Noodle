import test from 'node:test';
import assert from 'node:assert/strict';
import { parseQuiz } from '../app/js/quiz.js';
import { wantsCode, withItsCode } from '../app/js/setup/mac/listings.js';
import { askQuiz, quizFault, quizText, sameIdea } from '../app/js/setup/mac/writing.js';

const pages = 'A loop that adds.\n```\nsum = 0\nfor k in range(1, 4):\n    sum = sum + k\n```\nAnd one that halves.\n```\ndef halve(n):\n    count = 0\n    while n > 1:\n        n = n // 2\n        count = count + 1\n    return count\n```';
const q = (ask, why = 'It is so.', right = '3') => ({ ask, right, wrong: ['1', '2', '5'], why });
const shown = (one) => /```\n([\s\S]*)\n```/.exec(withItsCode(one, pages).ask)?.[1].split('\n')[0];

test('a question on code is shown with the code it is about', () => {
  assert.equal(shown(q('How many times does this loop run?', 'k is 1, 2 and then 3, so `sum` is added to three times.')), 'sum = 0');
  assert.equal(shown(q('What does `halve(8)` return?')), 'def halve(n):');
  assert.equal(shown(q('What is the final value of count when n is 8?')), 'def halve(n):');
  assert.match(withItsCode(q('What does the code above leave in sum?', 'sum is 6'), pages).ask, /^What does the code below leave in sum\?\n\n```\nsum = 0/);
});

test('one with enough code of its own, or that isn’t about the code, stays as it is', () => {
  for (const ask of ['What does range(1, 4) include?', 'After running b = a[:], what changes?', 'What does `print(7 // 2 + 1 * 3)` show?', 'What is a base case?', 'Which count is the smallest?']) assert.equal(withItsCode(q(ask), pages).ask, ask);
  assert.equal(withItsCode(q('What does this code print?'), 'No code here.').ask, 'What does this code print?');
});

test('one that points at code nobody can see is turned away, and a maths question isn’t', () => {
  const fault = (ask) => quizFault(q(ask), () => []);
  assert.equal(fault('What does this code print?'), 'page');
  assert.equal(fault('How many times does the loop below run?'), 'page');
  assert.equal(fault(withItsCode(q('How many times does this loop run?', 'sum goes up to 6'), pages).ask), null);
  for (const ask of ['Which of the following functions is even?', 'Which of the following statements is true?', 'What is a loop in a graph?']) assert.ok(!wantsCode(ask) && fault(ask) === null, ask);
});

test('questions on the same code can differ, and the same words on other code are another question', () => {
  const [a, b] = ['What is the last value of sum?', 'How many times does this loop run?'].map((ask) => withItsCode(q(ask, 'It is about `sum`.', String(ask.length)), pages));
  assert.ok(!sameIdea(a, b));
  const print = (code) => q(`What does this print?\n\n\`\`\`\n${code}\n\`\`\``);
  assert.ok(!sameIdea(print('print(1 + 2)'), print('print(6 // 2)')) && sameIdea(print('print(1 + 2)'), print('print(1 + 2)')));
});

test('code in a quiz is kept when it is saved and read back, whatever its lines start with', () => {
  const ask = 'What is this?\n\n```\n- name: x\n+ y\n  = z\n```';
  const [got, ...more] = parseQuiz(quizText([q(ask)]));
  assert.deepEqual([got.ask, got.choices.length, more.length], [ask, 4, 0]);
  assert.ok(askQuiz({ name: 'Loops', pages }).messages[0].parts[0].text.includes('The code is shown under your question.'));
});
