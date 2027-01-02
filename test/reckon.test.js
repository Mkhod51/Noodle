import test from 'node:test';
import assert from 'node:assert/strict';
import { figure, firstSlip, reckoned, side } from '../app/js/setup/mac/reckon.js';
import { workOut } from '../app/js/setup/mac/answering.js';
import { dollared } from '../app/js/setup/mac/typed.js';

const right = (text) => { const s = firstSlip(text); return s && [text.slice(s.from, s.to), figure(s.value, s.left)]; };

test('a sum with units, angles and roots in it is worked out', () => {
  assert.equal(side('(2.0 \\, \\text{kg})(10 \\, \\text{m/s}^2) \\sin(30^\\circ)').value.toFixed(6), '10.000000');
  assert.equal(side('\\cos^2 60^{\\circ}').value.toFixed(6), '0.250000');
  assert.equal(side('4 \\pi').value.toFixed(4), '12.5664');
  assert.equal(side('3 e^{-2}').value.toFixed(4), '0.4060');
  assert.equal(side('\\ln(0.5)').value.toFixed(4), '-0.6931');
  for (const t of ['\\sin(30)', '90^\\circ', 'mg \\sin(30^\\circ)', '\\text{the area}', 'f(2)']) assert.equal(side(t).value, null, t);
});

test('the first sum that is wrong is found, with what it should be', () => {
  assert.deepEqual(right('So $W = (2.0)(9.81)\\sin(30^{\\circ})(5) = 61.2$ J, and $3 + 4 = 8$.'), ['61.2', '49.05']);
  assert.deepEqual(right('$$E = \\frac{1}{2} \\times 3 \\times 4^2 \\approx 26 \\text{ J}$$'), ['26 \\text{ J}', '24']);
  assert.deepEqual(right('$\\frac{1}{3} + \\frac{1}{6} = \\frac{2}{3}$'), ['\\frac{2}{3}', '\\frac{1}{2}']);
  assert.deepEqual(right('$v = \\sqrt{2 \\times 8} = 5$'), ['5', '4']);
});

test('what is right, rounded, in other units or not a sum is left alone', () => {
  for (const t of ['$3 \\times 1.37 = 4.1$', '$2.5 \\times 4 \\text{ m} = 1000 \\text{ cm}$', '$4774 \\text{ J} = 4.77 \\text{ kJ}$', '$x = 3 \\times 2 = y$', '$7 + 8 = 3 \\pmod{12}$', '`3 * 4 = 13`', '$5 \\neq 6$', '$1 + 1 \\leq 3 = 3$', '```\nx = 2 * 3 = 7\n```', 'rows 3 to 5', '$1{,}200 \\times 2 = 2{,}400$']) assert.equal(right(t), null, t);
});

test('a sum in a sentence counts, and one that was in the question doesn’t', () => {
  assert.deepEqual(right('The box needs 2 × 9.8 × 3 = 6 joules.'), ['6', '58.8']);
  for (const t of ['Rows 3 - 5 = 3 rows', 'From 1.5 + 2 = 3.5 it follows', 'In 3 + 4 = 7 + 1 steps']) assert.equal(right(t), null, t);
  assert.equal(firstSlip('A is wrong, since $3 \\times 4 = 13$ is not true.', 'Which is right?\nA. 3 × 4 = 13'), null);
});

test('the right number goes in and the model carries on from there', async () => {
  const asked = [];
  const ask = async (body) => {
    asked.push(body);
    if (!body.start) return { ok: true, text: 'The tea needs $3 \\times 1.5 = 5$ spoons, and $5 \\times 2 = 10$ grams.\nANSWER: 10' };
    if (body.start.endsWith('= 4.5')) return { ok: true, text: '$ spoons, and $4.5 \\times 2 = 8$ grams.\nANSWER: 8' };
    return { ok: true, text: '$ grams.\nANSWER: 9' };
  };
  const got = await reckoned(ask, { kind: 'answer', most: 5 });
  assert.equal(got.text, 'The tea needs $3 \\times 1.5 = 4.5$ spoons, and $4.5 \\times 2 = 9$ grams.\nANSWER: 9');
  assert.deepEqual(asked.map((b) => [b.kind, b.most]), [['answer', 5], ['more', 5], ['more', 5]]);
  // It never goes round for ever, and a reply that fails leaves what there was.
  let n = 0;
  await reckoned(async (b) => { n += 1; return { ok: true, text: `${b.start ? '$ and ' : ''}$1 + 1 = 3$` }; }, {}, 4);
  assert.equal(n, 5);
  assert.equal((await reckoned(async (b) => (b.start ? { ok: false, why: 'long' } : { ok: true, text: '$1 + 1 = 3$' }), {})).text, '$1 + 1 = 3$');
});

test('an answer line for each part becomes one at the end', async () => {
  const reply = async () => ({ ok: true, text: '(a) Count them.\nANSWER: (a) 3 pots\n\n(b) Count these.\n\nANSWER: (b) 7 cups' });
  const { text, final } = await workOut({ reply, maths: () => [] }, { question: 'Look.\n(a) How many pots?\n(b) How many cups?' });
  assert.deepEqual([final, text], ['(a) 3 pots; (b) 7 cups', '(a) Count them.\n\n(b) Count these.\n\n**Answer:** (a) 3 pots; (b) 7 cups']);
});

test('the last line says what was worked out for a part that was left to the end', async () => {
  const reply = async (body) => ({ ok: true, text: /Answer only part/.test(body.messages[0].parts[0].text) ? 'It is 7.\nANSWER: 7 cups' : '(a) Count them: 3.\nANSWER: (a) 3 pots; (b) 9 cups' });
  const { text, final } = await workOut({ reply, maths: () => [] }, { question: 'Look.\n(a) How many pots?\n(b) How many cups?' });
  assert.equal(final, '(a) 3 pots; (b) 7 cups');
  assert.ok(text.endsWith('**Answer:** (a) 3 pots; (b) 7 cups') && text.includes('(b) It is 7.'));
});

test('maths without its dollar signs gets them, and code and the rest stay as they are', () => {
  assert.equal(dollared('A slope at 30^{\\circ}, where \\mu_{k} = 0.2 (or \\frac{1}{5}).'), 'A slope at $30^{\\circ}$, where $\\mu_{k}$ = 0.2 (or $\\frac{1}{5}$).');
  for (const t of ['$x^{2}$ and `a_{b}`', 'snake\\_case and 2^10', '```\nx^{2}\n```', 'It costs $5']) assert.equal(dollared(t), t);
});

test('the cells of a table are apart, and long division is not a wrong sum', () => {
  assert.equal(firstSlip('$$\\begin{array}{cc} 7-0=7 & 8-8=0 & 12-12=0 \\end{array}$$'), null);
  assert.equal(firstSlip('$530 / 288 = 1 \\text{ rem } 242$ and so 530 / 288 = 1 rem 242.'), null);
  assert.ok(firstSlip('$$\\begin{aligned} x &= 2 \\times 3 \\\\ &= 6 \\times 2 = 13 \\end{aligned}$$'));
});

test('a sum on one line and what it comes to on the next are one sum', () => {
  const two = (a, b) => firstSlip(`So $${a}$.\n    $${b}$.`);
  assert.equal(Math.round(two('W_f = -(0.2 \\times 3 \\times 9.81 \\times \\cos(30^{\\circ})) \\times 2.5', 'W_f = -12.3375 \\, \\text{J}').value * 100), -1274);
  assert.equal(two('W = 2 \\times 3', 'W = 6'), null);
  assert.equal(two('W = 2 \\times 3', 'v = 7'), null);
  assert.equal(two('W = 2 + 4 = 6', 'W = 7'), null);
  assert.equal(firstSlip('First $W = 2 \\times 3$, and for the other block $W = 7$.'), null);
});
