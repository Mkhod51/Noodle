import test from 'node:test';
import assert from 'node:assert/strict';
import { mathsProblems } from '../app/js/markdown.js';
import { mayBeTall, withTallSigns } from '../app/js/setup/formulas.js';
import { toLines } from '../app/js/setup/lines.js';

// A scrap of text as PDF.js gives it. Letters are half as wide as they are tall here, unless it says.
const at = (str, x, y, { size = 10, width = [...str].length * size * 0.5, font = 'text' } = {}) => ({ str, width, height: size, transform: [size, 0, 0, size, x, y], fontName: font });
const end = { str: '', width: 0, height: 0, transform: [0, 0, 0, 0, 0, 0], hasEOL: true };
const fonts = { big: { name: 'ABCDEF+CMEX10' }, sign: { name: 'ABCDEF+CMSY10' }, text: { name: 'ABCDEF+CMR10' } };
const big = (str, x, y, width = 8) => at(str, x, y, { font: 'big', width });
const small = (str, x, y) => at(str, x, y, { size: 7 });
const lines = (...items) => toLines(withTallSigns(items, (name) => fonts[name] ?? {}), (x, y) => [x, 800 - y]);

test('a matrix is one piece of its line, with its rows and columns', () => {
  const [line, ...more] = lines(at('Let A =', 10, 500), end, big('\u0012', 50, 515), end, at('1', 60, 506), at('−5', 78, 506, { width: 12 }), end, at('10', 60, 494), at('2', 82, 494), end, big('\u0013', 92, 515), end, at('. Find A.', 101, 500));
  assert.equal(line.text, 'Let A = (1 −5; 10 2). Find A.');
  assert.equal(line.maths, 'Let A = \\begin{pmatrix} 1 & −5 \\\\ 10 & 2 \\end{pmatrix}. Find A.');
  assert.deepEqual([more, mathsProblems('$\\begin{pmatrix} 1 & −5 \\\\ 10 & 2 \\end{pmatrix}$')], [[], []]);
  // The picture of a question is cut out by its lines, so this one is as tall as its brackets.
  assert.ok(line.rect[1] <= 800 - 514 && line.rect[3] >= 800 - 492, `${line.rect}`);
});

test('a bracket in pieces, dots down and across, a power after it, and indexes inside', () => {
  const [line] = lines(big('\uf8ee', 50, 520), big('\uf8f0', 50, 500), at('a', 60, 512), small('1', 65, 510), at('· · ·', 80, 512), end, ...[502, 498.5, 495].map((y) => at('.', 62, y, { width: 3 })), end, at('a', 60, 486), small('n', 65, 484), end, big('\uf8f9', 110, 520), big('\uf8fb', 110, 500), small('T', 119, 518));
  assert.equal(line.maths, '\\begin{bmatrix} a_{1} & \\cdots \\\\ \\vdots & \\\\ a_{n} & \\end{bmatrix}^{T}');
});

test('a brace with two cases, and what is said after both of them', () => {
  const [line, ...more] = lines(at('f =', 20, 500), big('\u001a', 40, 515), at('x', 50, 506), at('if x > 0', 70, 506), end, at('0', 50, 494), at('otherwise', 70, 494), end, at('for all x.', 130, 500));
  assert.equal(line.maths, 'f = \\begin{cases} x & \\text{if }x > 0 \\\\ 0 & \\text{otherwise} \\end{cases} for all x.');
  assert.equal(more.length, 0);
});

test('a sum and an integral have their own signs and limits, not the letters X and Z', () => {
  assert.equal(lines(at('S =', 20, 500), end, small('n', 46, 514), end, big('X', 40, 509.5, 14), end, small('k=1', 42, 489), end, at('k', 56, 500))[0].maths, 'S = \\sum_{k=1}^{n} k');
  assert.equal(lines(at('I =', 20, 500), big('Z', 40, 513.6, 6), small('1', 50, 511), end, small('0', 46, 490), end, at('x dx', 58, 500))[0].maths, 'I = \\int_{0}^{1} x dx');
  assert.equal(lines(at('XYZ', 20, 500), at('X', 60, 500))[0].text, 'XYZ X');
});

test('a fraction is two lines round the one beside it, and two lines of words are not', () => {
  const [line] = lines(at('y =', 20, 500), end, at('x + 1', 40, 506.8), end, at('2x', 47.5, 493.1), end, at('+ 3', 69, 500));
  assert.deepEqual([line.text, line.maths], ['y = (x + 1)/2x + 3', 'y = \\frac{x + 1}{2x} + 3']);
  assert.equal(lines(at('Some words', 20, 500), end, at('and more.', 22, 488), end, at('Go on', 20, 476)).length, 3);
  // In a line of words it is small. After a letter the same two would be a power and an index.
  assert.equal(lines(at('Take', 20, 500), small('1', 45, 503.9), end, small('2', 45, 496.5), end, at('of it', 52, 500))[0].maths, 'Take \\frac{1}{2} of it');
  assert.match(lines(at('Take x', 20, 500), small('2', 50, 503.9), small('1', 50, 496.5), at('of it', 58, 500))[0].maths, /x(?:\^\{2\}_\{1\}|_\{1\}\^\{2\})/);
  assert.equal(lines(at('and', 20, 500), big('\u0000', 40, 508.5, 5), small('n', 46, 504.4), end, small('k', 46, 496.5), end, big('\u0001', 50, 508.5, 5), at('ways', 60, 500))[0].maths, 'and \\binom{n}{k} ways');
});

test('a browser’s brackets, two rows tall, are ordinary ones in with the words', () => {
  const [line, ...more] = lines(at('A = (', 20, 500), at('1', 46, 505), at('5', 60, 505), end, at('4', 46, 493), at('2', 60, 493), end, at('), B', 66, 500));
  assert.deepEqual([line.text, more.length], ['A = (1 5; 4 2), B', 0]);
  const words = [at('see f(', 20, 500), at('x', 50, 500), at(') and', 55, 500), end, at('so', 48, 488)];
  assert.deepEqual(lines(...words).map((l) => l.text), ['see f(x) and', 'so']);
});

test('a struck out sign is one sign, and a 6 before = is a 6', () => {
  assert.equal(lines(at('x', 20, 500), at('6', 30, 500, { font: 'sign', width: 0 }), at('= 0', 30, 500))[0].text, 'x ≠ 0');
  assert.equal(lines(at('f : A', 20, 500), at('7', 50, 500, { font: 'sign', width: 0 }), at('→ B', 50, 500))[0].text, 'f : A ↦ B');
  assert.equal(lines(at('6', 20, 500), at('= x', 30, 500))[0].text, '6 = x');
});

test('fonts are only looked up for a page that may need it', () => {
  assert.ok(mayBeTall([at('\u0012', 0, 0)]) && mayBeTall([at('X', 0, 0)]) && !mayBeTall([at('Cells', 0, 0), { ...at(' ', 0, 0), height: 0 }]));
});
