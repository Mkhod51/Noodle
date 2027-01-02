// Made-up games with known answers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mathsProblems } from '../app/js/markdown.js';
import { copied, equilibriaAnswer, namesIn, pureEquilibria, deleteDominated, dominatedAnswer, solveGame, solveZeroSum, zeroSumAnswer } from '../app/js/setup/mac/games.js';

const last = (text) => text.split('\n').at(-1);
const num = ({ n, d }) => Number(n) / Number(d);

test('a zero-sum game gets its exact value and both mixes', () => {
  assert.equal(last(zeroSumAnswer([[4, 1], [2, 3]])), "**Answer:** The value is $\\frac{5}{2}$. The first player's best mix is $\\left(\\frac{1}{4}, \\frac{3}{4}\\right)$, and the second player's is $\\left(\\frac{1}{2}, \\frac{1}{2}\\right)$.");
  assert.equal(last(zeroSumAnswer([[5, 2], [7, 3]])), '**Answer:** The value is $3$. The first player always plays row 2, and the second always plays column 2.');
  assert.equal(num(solveZeroSum([[0.5, -1.5], [-0.5, 1]]).value), -1 / 14);
  for (const text of [zeroSumAnswer([[-4, 1.5, 3], [2, -3, 0], [0, 1, -2]]), zeroSumAnswer([[0, -1, 1], [1, 0, -1], [-1, 1, 0]])]) assert.deepEqual(mathsProblems(text), []);
});

test('neither player can do better than the mixes it gives', () => {
  let state = 7;
  const next = (n) => { state = (state * 16807) % 2147483647; return state % n; };
  for (let k = 0; k < 300; k += 1) {
    const [m, n] = [2 + next(4), 2 + next(4)];
    const table = Array.from({ length: m }, () => Array.from({ length: n }, () => next(15) - 7));
    const { value, first, second } = solveZeroSum(table);
    const [v, x, y] = [num(value), first.map(num), second.map(num)];
    assert.ok([...x, ...y].every((p) => p >= 0) && [x, y].every((l) => Math.abs(l.reduce((a, b) => a + b) - 1) < 1e-9));
    assert.ok(table[0].every((_, j) => table.reduce((s, r, i) => s + r[j] * x[i], 0) >= v - 1e-9) && table.every((r) => r.reduce((s, a, j) => s + a * y[j], 0) <= v + 1e-9), JSON.stringify(table));
  }
});

test('dominated moves go one at a time, and a game that could end two ways is left alone', () => {
  const table = [[[1, 0], [1, 2], [0, 1]], [[0, 3], [0, 1], [2, 0]]];
  assert.deepEqual(deleteDominated(table, { strict: true }).left, [[0], [1]]);
  assert.equal(last(dominatedAnswer(table, { strict: true })), '**Answer:** Row 1 and column 2 are left, with payoffs $(1, 2)$.');
  // The order matters here once moves that are only as good can go.
  const either = [[[1, 1], [0, 0]], [[1, 1], [2, 1]], [[0, 0], [2, 1]]];
  assert.equal(deleteDominated(either), null);
  // Nothing goes, so there is no one cell to name.
  assert.equal(dominatedAnswer([[[3, 3], [0, 5]], [[5, 0], [1, 1]]].map((r) => [...r].reverse()).concat([[[9, 0], [0, 9]]])), null);
});

test('a table only counts when its numbers are all in the question', async () => {
  const question = 'A zero-sum game has payoffs to player 1, who picks the row. d1: (4, 1), d2: (2, −3). Find the value.';
  assert.equal(copied([[4, 1], [2, -3]], question), true);
  for (const wrong of [[[4, 1], [2, 3]], [[4, 1], [2, 1]], [[4, 1], [2, 4]], [[4, 2], [1, -3]]]) assert.equal(copied(wrong, question), false);
  let asked = 0;
  const talk = (task, rows) => ({ shaped: async (b) => { asked += 1; return b.schema.properties.task ? { task } : { rows }; } });
  const zero = 'zero-sum: value and mixed strategies';
  const tools = { maths: mathsProblems, talk: talk(zero, [[4, 1], [2, -3]]) };
  assert.match(await solveGame(question, tools), /The value is \$1\$/);
  assert.equal(await solveGame(question, { ...tools, talk: talk(zero, [[4, 1], [2, 3]]) }), null);
  assert.equal(await solveGame(question, { ...tools, talk: talk('other', []) }), null);
  assert.equal(await solveGame(question, { ...tools, talk: talk(zero, [[4, 1], [2]]) }), null);
  asked = 0;
  for (const other of ['Integrate 1, 2, 3 and 4.', `(a) ${question} (b) Explain why.`]) assert.equal(await solveGame(other, tools), null);
  assert.equal(asked, 0);
  assert.equal(await solveGame(question.replace('payoffs to player 1', 'losses to player 1'), tools), null);
});

test('a game with several best mixes says so, and one with a single best mix does not', () => {
  assert.equal(solveZeroSum([[1, -1], [-1, 1]]).only, true);
  assert.equal(solveZeroSum([[1, -1, 1], [-1, 1, -1]]).only, false);
  assert.match(zeroSumAnswer([[1, -1, 1], [-1, 1, -1]]), /may be other choices/);
  assert.doesNotMatch(zeroSumAnswer([[1, -1], [-1, 1]]), /may be other choices/);
});

test('taking out moves that are only as good is not used to find equilibria', () => {
  // Nobody gains by leaving the bottom right corner either.
  const weak = [[[1, 1], [0, 0]], [[0, 0], [0, 0]]];
  assert.ok(dominatedAnswer(weak));
  assert.ok(dominatedAnswer([[[3, 3], [2, 1]], [[1, 2], [0, 0]]], { equilibrium: true }));
  assert.equal(dominatedAnswer(weak, { equilibrium: true }), null);
});

test('pure equilibria are found cell by cell, and the moves keep the names the question gives them', async () => {
  const table = [[[2, 1], [0, 0]], [[0, 0], [1, 2]]];
  assert.deepEqual(pureEquilibria(table), [[0, 0], [1, 1]]);
  assert.match(last(equilibriaAnswer(table, { pure: true })), /There are 2 equilibria in pure strategies: row 1 with column 1, where the payoffs are \$\(2, 1\)\$; row 2 with column 2/);
  // There is one with mixing as well.
  assert.equal(equilibriaAnswer(table), null);
  assert.match(last(equilibriaAnswer([[[1, 0], [0, 1]], [[0, 1], [1, 0]]], { pure: true })), /no equilibrium in pure/);
  const question = 'Find every Nash equilibrium in pure strategies of the game with payoffs $(2, 1), (0, 0)$ in the first row and $(0, 0), (1, 2)$ in the second.';
  const talk = (rows) => ({ shaped: async (b) => (b.schema.properties.task ? { task: 'zero-sum: value and mixed strategies' } : { rows }) });
  assert.match(await solveGame(question, { maths: mathsProblems, talk: talk(table) }), /There are 2 equilibria/);
  // Read as one number a cell, a row went missing.
  assert.equal(await solveGame(question.replace('Nash equilibrium', 'solution'), { maths: mathsProblems, talk: talk([[2, 1], [0, 0], [1, 2]]) }), null);
  const named = '$$\n\\begin{array}{c|ccc}\n & L & M & R \\\\\n\\hline\nT & (3, 1) & (0, 0) & (5, 0) \\\\\nB & (2, 4) & (1, 1) & (4, 3)\n\\end{array}\n$$';
  assert.deepEqual(namesIn(named, 2, 3), { rows: ['T', 'B'], columns: ['L', 'M', 'R'] });
  assert.deepEqual(namesIn('| | Left | Right |\n|---|---|---|\n| Up | 1 | 2 |\n| Down | 3 | 4 |', 2, 2), { rows: ['Up', 'Down'], columns: ['Left', 'Right'] });
  assert.deepEqual(namesIn('The rows are d1: (4, 1), d2: (2, 3).', 2, 2), { rows: ['d1', 'd2'], columns: null });
  assert.deepEqual(namesIn('Two players.\nL M R\nT (3, 1) (0, 0) (5, 0)\nB (2, 4) (1, 1) (4, 3)\nDelete', 2, 3), { rows: ['T', 'B'], columns: ['L', 'M', 'R'] });
  assert.deepEqual(namesIn('The game\nT 3 1\nB 2 4', 2, 2), { rows: ['T', 'B'], columns: null });
  const text = dominatedAnswer([[[3, 1], [0, 0], [5, 0]], [[2, 4], [1, 1], [4, 3]]], { strict: true, names: namesIn(named, 2, 3) });
  assert.match(text, /Take out \*\*column M\*\*/);
  assert.match(last(text), /Row T and column L are left/);
});
