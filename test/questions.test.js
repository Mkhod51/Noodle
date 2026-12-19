import test from 'node:test';
import assert from 'node:assert/strict';
import { parseQuestion, toHtml } from '../app/js/markdown.js';
import { textProblems } from '../scripts/check-modules.js';

const file = '# Question\n\nFind $x_1$ if it costs \\$5.\n\n# Answer\n\n$$\nx_1 = 2\n$$\n\n**Done.**\n';

test('a question file splits into its question and its answer', () => {
  assert.deepEqual(parseQuestion(file), { question: 'Find $x_1$ if it costs \\$5.', answer: '$$\nx_1 = 2\n$$\n\n**Done.**' });
  assert.deepEqual(parseQuestion('# Question\nOnly this'), { question: 'Only this', answer: '' });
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
  assert.deepEqual(textProblems('# Question\nx', true), []);
  assert.equal(textProblems(null, true).length, 1);
  assert.match(textProblems('# Question\nx', false)[0], /# Answer/);
  assert.match(textProblems('# Question\n$\\nope$', true)[0], /cannot be shown/);
  assert.match(textProblems('# Question\n$x', true)[0], /partner/);
});
