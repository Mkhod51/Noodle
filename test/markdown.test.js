import test from 'node:test';
import assert from 'node:assert/strict';
import { toHtml, toReplyHtml } from '../app/js/markdown.js';

const own = (html) => (html.match(/katex-display/g) || []).length;

test('in a reply every formula gets its own line, and a name stays in its sentence', () => {
  assert.equal(own(toReplyHtml('Since $n = 5$, you get $\\frac{1}{2}$.')), 2);
  assert.equal(own(toReplyHtml('Here $n$ and $P(A)$ and $\\bar x$ are fine.')), 0);
  assert.equal(own(toReplyHtml('1. First $a + b$\n2. Then **$x = 2$**')), 2);
  assert.equal(own(toReplyHtml('$$x = 2$$')), 1);
  assert.equal(own(toReplyHtml('$\\lambda$ and $\\leftarrow$')), 0);
});

test('a full stop after a formula stays with it', () => {
  const html = toReplyHtml('So $x = 2$. Then stop.');
  assert.match(html, /<\/span> Then stop/);
});

test('course text keeps its maths where it was written', () => {
  assert.equal(own(toHtml('Since $n = 5$, stop.')), 0);
});
