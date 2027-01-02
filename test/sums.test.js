import test from 'node:test';
import assert from 'node:assert/strict';
import { chances, worth, wrongOrder, wrongSums } from '../app/js/setup/mac/sums.js';

test('a formula with only numbers in it is worked out', () => {
  assert.deepEqual(['$\\frac{1}{2}$', '50\\%', '$2^{3} + 1$', '$\\binom{5}{2}$', '3!', '$1,000$', '$200 000$', '$3\\frac{1}{2}$', '$x$', 'two'].map((t) => worth(t)), [0.5, 0.5, 9, 10, 6, 1000, 200000, 3.5, null, null]);
});

test('a sum that doesn’t come out is found', () => {
  assert.deepEqual(wrongSums('So $\\frac{32}{96} = \\frac{2}{3}$ of them.'), [['\\frac{32}{96}', '\\frac{2}{3}']]);
  assert.equal(wrongSums('$$1 - 0.7 = 0.4$$ and then 10 - 1 = 8.').length, 2);
  assert.equal(wrongSums('$0.8 \\times 0.5 = 0.45$').length, 1);
  assert.equal(wrongSums('$\\frac{1}{8} \\times 100 = 25\\%$').length, 1);
  assert.equal(wrongSums('$p = 2 \\times 9 = 19$').length, 1);
});

test('sums that come out, are rounded, or aren’t only numbers are left alone', () => {
  for (const text of ['$\\frac{2}{3} = 0.67$', '$0.05 = 5\\%$', '$17 = 2 \\mod 5$', '$n = 7$, $m = 9$', '$2m = 18$', '$1 + 2 + \\dots + 10 = 55$', '2 + 3 = 5 and 6 x 7 = 42', '$18 \\ne 21$', '$101_2 = 5$', 'On 3-4 = two pages', '$f(3) = 9$', '$\\sqrt{2} = 1.414$',
    '1011 + 1 = 1100', '$1 + 1 = 0$', '$5 + 4 = 2$ modulo 7', 'In $\\mathbb{Z}_7$, $5 + 4 = 2$.', '$\\frac{3}{4} \\times 100 = 75\\%$', '$3\\frac{1}{2} = 3.5$', '$2 \\times 10^8 = 200 000 000$', 'then $0 = 1$, a contradiction', '$1234 = 1.2 \\times 10^3$', '$3.0 \\times 10^8 / 6.0 \\times 10^{14} = 5 \\times 10^{-7}$', 'From 9:30 + 2 = 11:30', 'rows 3 - 5 = 3 rows']) assert.deepEqual(wrongSums(text), [], text);
});

test('a number said to be bigger than a bigger one is found', () => {
  assert.deepEqual(['a higher payoff (3 > 4)', '$5 < 2$'].map(wrongOrder), [true, true]);
  for (const text of ['(6 > 5)', '$n > 4$', '$2n > 4$', '$-3 < 1$', 'x < 2', '$10^3 > 4$']) assert.equal(wrongOrder(text), false, text);
});

test('two formulas of chances that always come to the same are seen', () => {
  const same = (a, b) => { const [x, y] = [chances(a), chances(b)]; return !!x && !!y && x.every((v, k) => Math.abs(v - y[k]) < 1e-9); };
  assert.ok(same('$P(A|B)P(B)$', '$P(B \\mid A) P(A)$'));
  assert.ok(same('$P(A \\cup B)$', '$P(A) + P(B) - P(A \\cap B)$'));
  assert.ok(same("$1 - P(A^c)$", 'P(A)'));
  assert.ok(same('$\\frac{P(A \\cap B)}{P(B)}$', '$P(A|B)$'));
  assert.ok(!same('$P(A)P(B)$', '$P(A \\cap B)$'));
  assert.ok(!same('$P(A|B)$', '$P(B|A)$'));
  assert.equal(chances('$P(X > 2)$'), null);
  assert.equal(chances('$2x$'), null);
});
