import test from 'node:test';
import assert from 'node:assert/strict';
import { parseQuestion, toHtml } from '../app/js/markdown.js';
import { copyText } from '../app/js/questions.js';
import { textProblems } from '../scripts/check-modules.js';

const file = '# Question\n\nFind $x_1$ if it costs \\$5.\n\n# Answer\n\n$$\nx_1 = 2\n$$\n\n**Done.**\n';

test('a question file splits into its question and its answer', () => {
  assert.deepEqual(parseQuestion(file), { question: 'Find $x_1$ if it costs \\$5.', official: '', answer: '$$\nx_1 = 2\n$$\n\n**Done.**' });
  assert.deepEqual(parseQuestion('# Question\nOnly this'), { question: 'Only this', official: '', answer: '' });
  assert.equal(parseQuestion('# Question\nx\n# Official answer\nyes\n# Answer\nmore').official, 'yes');
});

test('maths is drawn, underscores and all, and money is left alone', () => {
  const html = toHtml(file.split('# Answer')[0]);
  assert.ok(html.includes('class="katex"'));
  assert.ok(html.includes('costs $5'));
  assert.ok(!html.includes('<em>'));
  assert.ok(toHtml('$$\n\\begin{aligned}a&=b\\\\c&=d\\end{aligned}\n$$').includes('katex-display'));
});

test('HTML in a file is shown, not run', () => {
  assert.ok(!toHtml('<img src=x onerror=alert(1)> and <b>x</b>').match(/<(img|b)\b/));
});

test('the checker reports missing text, missing answers and broken maths', () => {
  assert.deepEqual(textProblems(file, false), []);
  assert.deepEqual(textProblems('# Question\nx\n# Official answer\ny', true), []);
  assert.equal(textProblems(null, true).length, 1);
  assert.match(textProblems('# Question\nx', false)[0], /# Answer/);
  assert.match(textProblems('# Question\n$\\nope$\n# Answer\ny', false)[0], /cannot be shown/);
  assert.match(textProblems('# Question\n$x\n# Answer\ny', false)[0], /partner/);
});

test('copying gives the question, the answer or both, and says who wrote the answer', () => {
  const mod = { code: 'CS1' };
  const q = { source: 'Sheet 1, question 2', hint: 'Try n = 1.' };
  const ours = { question: 'Why?', official: '', answer: 'Because.' };
  assert.equal(copyText(mod, q, ours, 'question'), 'CS1, Sheet 1, question 2\n\nWhy?\n\nTry n = 1.\n');
  assert.equal(copyText(mod, q, ours, 'answer'), 'CS1, Sheet 1, question 2\n\nAnswer, written by Claude:\n\nBecause.\n');
  assert.equal(copyText(mod, q, ours, 'both'), 'CS1, Sheet 1, question 2\n\nWhy?\n\nTry n = 1.\n\nAnswer, written by Claude:\n\nBecause.\n');
  const official = { question: 'Why?', official: 'Since.', answer: 'More.' };
  assert.equal(copyText(mod, q, official, 'answer'), 'CS1, Sheet 1, question 2\n\nOfficial answer:\n\nSince.\n\nExtra explanation, written by Claude:\n\nMore.\n');
  assert.equal(copyText(mod, q, { question: 'Why?', official: '', answer: '' }, 'both'), '');
});
