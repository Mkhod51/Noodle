import test from 'node:test';
import assert from 'node:assert/strict';
import { advance, hideStars, scrollStep, splitBlocks } from '../app/js/stream.js';

test('advance paces bursts smoothly and catches up to the full text', () => {
  const target = 'This is a reply that arrived all at once in a single network burst.';
  let cursor = 0;
  const steps = [];
  for (let i = 0; i < 60 && cursor < target.length; i++) {
    cursor = advance(cursor, target, 16.67);
    steps.push(Math.floor(cursor));
  }
  assert.equal(cursor, target.length);
  assert.ok(steps.length > 5 && steps.length < 40, `expected smooth catch-up, took ${steps.length} frames`);
  // Faster at the start when far behind, gentler near the end.
  assert.ok(steps[0] > steps[steps.length - 1] - steps[steps.length - 2]);
});

test('advance snaps cleanly past LaTeX, escapes, and surrogate pairs', () => {
  const math = 'So $x^2 + 1$ and $$a = b$$ done';
  const afterInline = advance(3, math, 16.67);
  assert.equal(math.slice(0, Math.floor(afterInline)), 'So $x^2 + 1$');

  const afterBlock = advance(17, math, 16.67);
  assert.equal(math.slice(0, Math.floor(afterBlock)), 'So $x^2 + 1$ and $$a = b$$');

  const escaped = 'It costs \\$5 today';
  const afterSlash = advance(9, escaped, 16.67);
  assert.ok(Math.floor(afterSlash) >= 11);

  const emoji = 'Hi 😀 there';
  const afterEmoji = advance(3, emoji, 16.67);
  assert.notEqual(Math.floor(afterEmoji), 4);
});

test('advance clamps when already at or past target length', () => {
  assert.equal(advance(10, 'short', 16.67), 5);
  assert.equal(advance(0, 'hello', 0), 0);
});

test('splitBlocks separates paragraphs and keeps code fences and multi-line maths intact', () => {
  assert.deepEqual(splitBlocks('   \n\n  '), []);
  assert.deepEqual(
    splitBlocks('**Not quite**\n\nLook at step 2.\n\n$$x = 2$$\n\nTry again.'),
    ['**Not quite**', 'Look at step 2.', '$$x = 2$$', 'Try again.'],
  );
  assert.deepEqual(
    splitBlocks('Before\n\n$$\na = 1\n\nb = 2\n$$\n\nAfter'),
    ['Before', '$$\na = 1\n\nb = 2\n$$', 'After'],
  );
  assert.deepEqual(
    splitBlocks('Example:\n\n```js\nconst a = 1;\n\nconst b = 2;\n```\n\nDone.'),
    ['Example:', '```js\nconst a = 1;\n\nconst b = 2;\n```', 'Done.'],
  );
});

test('scrollStep eases toward zero without overshooting', () => {
  assert.equal(scrollStep(0, 16.67), 0);
  assert.equal(scrollStep(-5, 16.67), 0);
  assert.equal(scrollStep(0.7, 16.67), 0.7);
  const s60 = scrollStep(50, 16.67);
  const s120 = scrollStep(50, 8.33);
  assert.ok(s60 > 5 && s60 < 20);
  assert.ok(s120 > 2 && s120 < s60);
});

test('a list with blank lines in it stays one block, so numbering and nesting survive', () => {
  for (const list of ['1. First\n\n   More on first\n\n2. Second', '- a\n\n  - b\n\n- c', '1. Do this:\n\n   $$x = 1$$\n\n2. Then this']) {
    assert.deepEqual(splitBlocks(`Before\n\n${list}\n\nAfter`), ['Before', list, 'After']);
  }
});

test('hideStars keeps the stars of unfinished bold off the screen', () => {
  const whole = '**Not quite**\n\nLook at **step 2** again.';
  for (let i = 0; i <= whole.length; i++) {
    const shown = hideStars(whole.slice(0, i));
    assert.ok(!/\*/.test(shown.replace(/\*\*[^*]+\*\*/g, '')), shown);
  }
  assert.equal(hideStars(whole), whole);
  assert.equal(hideStars('**Not'), 'Not');
});
