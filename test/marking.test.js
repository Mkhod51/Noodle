import test from 'node:test';
import assert from 'node:assert/strict';
import { askMark, readMark } from '../app/js/marking.js';

test('the one who marks sees the question, its answer and the working, and which part to mark', () => {
  const body = askMark({ question: 'Add the apples.', official: '', answer: '**5**', working: '2 + 3 = 5', of: 4, only: '(a)' });
  const text = body.messages[0].parts[0].text;
  for (const part of ['<question>\nAdd the apples.', '<right_answer>\n**5**', '<working>\n2 + 3 = 5', 'Mark only (a)', 'worth 4 marks']) assert.ok(text.includes(part), part);
  assert.equal(body.seed, undefined);
  assert.match(askMark({ question: 'q', official: 'from the paper', answer: 'another', working: 'w', of: 1 }).messages[0].parts[0].text, /from the paper[\s\S]*worth 1 mark\./);
});

test('marks are read from the reply, and never go outside what the question is worth', () => {
  assert.deepEqual(readMark('NOTES: fine\nMARKS: 3\nLOST: The sign of $x$ is wrong.', 5), { got: 3, why: 'The sign of $x$ is wrong.' });
  assert.deepEqual(readMark('**MARKS:** 9 of 5\nLOST: nothing', 5), { got: 5, why: '' });
  assert.deepEqual(readMark('MARKS: 2\nLOST: nothing', 5), { got: 2, why: '' });
  assert.equal(readMark('I think this is quite good.', 5), null);
});
