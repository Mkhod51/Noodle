// Solves payoff-table games with arithmetic. The free model gets these wrong far more often than right when it works them
// out itself, but it copies a table well, so that is all it does here. Anything unusual gives null, and is answered the
// ordinary way.
const shape = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const rowsOf = (items) => shape({ rows: { type: 'array', maxItems: 10, items: { type: 'array', maxItems: 10, items } } });
const NUMBER = { type: 'number' };
const KINDS = { 'zero-sum: value and mixed strategies': 'zero', 'two payoffs in each cell: delete dominated moves': 'pairs', other: null };
const say = (text) => [{ role: 'user', parts: [{ text }] }];

export const askKind = (question) => ({ kind: 'game', messages: say(`${question}\n\nWhich kind of game question is this? Do not solve it.`), schema: shape({ task: { enum: Object.keys(KINDS) } }), most: 60 });
export const askTable = (question, kind) => ({
  kind: 'game',
  messages: say(`${question}\n\nCopy the payoff table from this game. Do not solve it. One list per row (d1, then d2, and so on), ${kind === 'zero' ? 'each entry a single number.' : 'each entry [first player, second player].'}`),
  schema: rowsOf(kind === 'zero' ? NUMBER : { type: 'array', minItems: 2, maxItems: 2, items: NUMBER }),
  most: 700,
});

// ---------- Exact numbers ----------

const gcd = (a, b) => { let [x, y] = [a < 0n ? -a : a, b < 0n ? -b : b]; while (y) [x, y] = [y, x % y]; return x || 1n; };
const fraction = (n, d = 1n) => { const g = gcd(n, d) * (d < 0n ? -1n : 1n); return { n: n / g, d: d / g }; };
const exact = (x) => { const [whole, part = ''] = Number(x).toFixed(6).replace(/0+$/, '').split('.'); return fraction(BigInt(whole + part), 10n ** BigInt(part.length)); };
const add = (a, b) => fraction(a.n * b.d + b.n * a.d, a.d * b.d);
const times = (a, b) => fraction(a.n * b.n, a.d * b.d);
const minus = (a, b) => add(a, { n: -b.n, d: b.d });
const over = (a, b) => fraction(a.n * b.d, a.d * b.n);
const than = (a, b) => { const d = a.n * b.d - b.n * a.d; return d > 0n ? 1 : d < 0n ? -1 : 0; };
const [ZERO, ONE] = [fraction(0n), fraction(1n)];
const sum = (list) => list.reduce(add, ZERO);
const most = (list) => list.reduce((a, b) => (than(b, a) > 0 ? b : a));
const least = (list) => list.reduce((a, b) => (than(b, a) < 0 ? b : a));
const tex = ({ n, d }) => (d === 1n ? `${n}` : `${n < 0n ? '-' : ''}\\frac{${n < 0n ? -n : n}}{${d}}`);

// The value of a zero-sum game, and a best mix for each player, by the simplex method. The first player picks the row.
// `only` is false when there may be other mixes that do as well.
export function solveZeroSum(table) {
  const a = table.map((row) => row.map(exact));
  const [m, n] = [a.length, a[0].length];
  // Moved up until every payoff is above zero, which moves the value by the same.
  const up = minus(ONE, least(a.flat()));
  const rows = a.map((row, i) => [...row.map((v) => add(v, up)), ...Array.from({ length: m }, (_, k) => (k === i ? ONE : ZERO)), ONE]);
  const goal = [...Array(n).fill({ n: -1n, d: 1n }), ...Array(m).fill(ZERO), ZERO];
  const base = rows.map((_, i) => n + i);
  for (;;) {
    const into = goal.slice(0, -1).findIndex((v) => v.n < 0n);
    if (into < 0) break;
    let out = -1;
    for (const [i, row] of rows.entries()) {
      if (row[into].n <= 0n) continue;
      const by = out < 0 ? -1 : than(over(row.at(-1), row[into]), over(rows[out].at(-1), rows[out][into]));
      if (by < 0 || (by === 0 && base[i] < base[out])) out = i;
    }
    const pivot = rows[out].map((v) => over(v, rows[out][into]));
    rows[out] = pivot;
    for (const row of [...rows.filter((r) => r !== pivot), goal]) { const k = row[into]; if (k.n) for (let j = 0; j < row.length; j += 1) row[j] = minus(row[j], times(k, pivot[j])); }
    base[out] = into;
  }
  const size = over(ONE, goal.at(-1));
  const second = Array.from({ length: n }, (_, j) => { const i = base.indexOf(j); return i < 0 ? ZERO : times(rows[i].at(-1), size); });
  const only = base.every((b, i) => rows[i].at(-1).n) && goal.slice(0, -1).every((v, j) => v.n || base.includes(j));
  return { value: minus(size, up), only, first: goal.slice(n, n + m).map((v) => times(v, size)), second };
}

// Moves that are never better than another, taken out one at a time: { steps, left: [rows, columns] }. Taking out moves that
// are only as good can end differently in a different order, and then there is no one answer: null.
export function deleteDominated(table, { strict = false } = {}) {
  const pay = (who, mine, theirs) => (who ? table[theirs][mine][1] : table[mine][theirs][0]);
  const beaten = (left, strictly) => [0, 1].flatMap((who) => left[who].flatMap((s) => {
    const by = left[who].find((t) => t !== s && (strictly ? left[1 - who].every((o) => pay(who, t, o) > pay(who, s, o))
      : left[1 - who].every((o) => pay(who, t, o) >= pay(who, s, o)) && left[1 - who].some((o) => pay(who, t, o) > pay(who, s, o))));
    return by === undefined ? [] : [{ who, out: s, by, strict: strictly, pays: left[1 - who].map((o) => [pay(who, by, o), pay(who, s, o)]) }];
  }));
  const without = (left, { who, out }) => left.map((list, k) => (k === who ? list.filter((x) => x !== out) : list));
  let left = [table.map((_, i) => i), table[0].map((_, j) => j)];
  const steps = [];
  for (let next = beaten(left, true)[0]; next; next = beaten(left, true)[0]) { steps.push(next); left = without(left, next); }
  if (strict) return { steps, left };
  const seen = new Map();
  const ends = (now) => {
    const key = JSON.stringify(now);
    if (!seen.has(key)) { const next = beaten(now, false); seen.set(key, next.length ? new Set(next.flatMap((s) => [...ends(without(now, s))])) : new Set([key])); }
    return seen.get(key);
  };
  if (table.length * table[0].length > 49 || ends(left).size > 1) return null;
  for (let next = beaten(left, false)[0]; next; next = beaten(left, false)[0]) { steps.push(next); left = without(left, next); }
  return { steps, left };
}

// ---------- In words ----------

const and = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);
const mix = (list) => `\\left(${list.map(tex).join(', ')}\\right)`;
const spread = (weights, payoffs) => weights.map((w, i) => [w, payoffs[i]]).filter(([w]) => w.n).map(([w, p]) => `${tex(w)} \\cdot ${p.n < 0n ? `(${tex(p)})` : tex(p)}`).join(' + ');
const matrix = (rows) => `$$\\begin{pmatrix} ${rows.map((r) => r.join(' & ')).join(' \\\\ ')} \\end{pmatrix}$$`;

export function zeroSumAnswer(table) {
  const a = table.map((row) => row.map(exact));
  const across = a[0].map((_, j) => a.map((row) => row[j]));
  const { value, first, second, only } = solveZeroSum(table);
  const others = only ? '' : ' There may be other choices that do as well, but the value is the same for all of them.';
  const [low, high] = [a.map(least), across.map(most)];
  const out = [`The payoffs to the first player, who picks the row, are\n\n${matrix(a.map((r) => r.map(tex)))}`];
  const [floor, roof] = [most(low), least(high)];
  out.push(`**One move each.** The smallest payoffs in the rows are $${low.map(tex).join(', ')}$, so the first player can be sure of $${tex(floor)}$. The largest in the columns are $${high.map(tex).join(', ')}$, so the second player can hold them to $${tex(roof)}$.`);
  if (!than(floor, roof)) {
    const [i, j] = [low.findIndex((v) => !than(v, floor)), high.findIndex((v) => !than(v, roof))];
    out.push(`These are equal, so row ${i + 1} against column ${j + 1} is a saddle point. Neither player gains by changing, and nobody needs to mix.`);
    out.push(`**Answer:** The value is $${tex(floor)}$. The first player always plays row ${i + 1}, and the second always plays column ${j + 1}.${others}`);
    return out.join('\n\n');
  }
  out.push('These differ, so both players have to mix their moves.');
  const used = (list) => list.flatMap((w, i) => (w.n ? [i] : []));
  const [rows, columns] = [used(first), used(second)];
  if (rows.length === 2 && columns.length === 2) {
    const side = (p, q) => `${tex(p)}p ${q.n < 0n ? '-' : '+'} ${tex({ n: q.n < 0n ? -q.n : q.n, d: q.d })}(1-p)`;
    const equal = (who, list, l, r) => `The ${who} plays ${list[0]} with probability $p$ and ${list[1]} with probability $1-p$, chosen so that the other player's two moves give the same: $${side(...l)} = ${side(...r)}$`;
    const [r, c] = [rows, columns];
    out.push(`**Finding the mix.** Only rows ${and(r.map((i) => i + 1))} and columns ${and(c.map((j) => j + 1))} are worth playing. ${equal('first player', r.map((i) => `row ${i + 1}`), [a[r[0]][c[0]], a[r[1]][c[0]]], [a[r[0]][c[1]], a[r[1]][c[1]]])}, so $p = ${tex(first[r[0]])}$. ${equal('second player', c.map((j) => `column ${j + 1}`), [a[r[0]][c[0]], a[r[0]][c[1]]], [a[r[1]][c[0]], a[r[1]][c[1]]])}, so $p = ${tex(second[c[0]])}$.`);
  }
  out.push(`**The first player** plays the rows with probabilities $${mix(first)}$. What they expect against each column:\n\n${across.map((col, j) => `- Column ${j + 1}: $${spread(first, col)} = ${tex(sum(col.map((v, i) => times(first[i], v))))}$`).join('\n')}\n\nThat is never less than $${tex(value)}$.`);
  out.push(`**The second player** plays the columns with probabilities $${mix(second)}$. What the first player expects from each row:\n\n${a.map((row, i) => `- Row ${i + 1}: $${spread(second, row)} = ${tex(sum(row.map((v, j) => times(second[j], v))))}$`).join('\n')}\n\nThat is never more than $${tex(value)}$. So neither player can do better, and the value is $${tex(value)}$.`);
  out.push(`**Answer:** The value is $${tex(value)}$. ${only ? 'The first player\'s best mix' : 'A best mix for the first player'} is $${mix(first)}$, and ${only ? 'the second player\'s' : 'one for the second player'} is $${mix(second)}$.${others}`);
  return out.join('\n\n');
}

// `equilibrium` is set when the question asks for one. Taking out a move that is only as good can lose one of those.
export function dominatedAnswer(table, { strict = false, equilibrium = false } = {}) {
  const got = deleteDominated(table, { strict });
  if (!got || (equilibrium && got.steps.some((s) => !s.strict)) || got.left[0].length > 1 || got.left[1].length > 1) return null;
  const cell = (p) => `$(${p.map((v) => tex(exact(v))).join(', ')})$`;
  const move = (who, i) => `${who ? 'column' : 'row'} ${i + 1}`;
  const out = ['The first player picks the row and gets the first number in each cell. The second player picks the column and gets the second.'];
  got.steps.forEach((s, k) => {
    const better = s.pays.map(([x, y]) => `${tex(exact(x))} ${x > y ? '>' : '='} ${tex(exact(y))}`).join(',\\ ');
    out.push(`${k + 1}. Take out **${move(s.who, s.out)}**. For the ${s.who ? 'second' : 'first'} player, ${move(s.who, s.by)} is ${s.strict ? 'always better' : 'never worse and sometimes better'}: $${better}$.`);
  });
  const [i, j] = [got.left[0][0], got.left[1][0]];
  out.push(`**Answer:** Row ${i + 1} and column ${j + 1} are left, with payoffs ${cell(table[i][j])}.`);
  return out.join('\n\n');
}

// ---------- From a question ----------

const GAME = /\b(games?|pay-?offs?|zero[- ]sum)\b/i;
// Whose payoffs these are, or who picks what, isn't the usual way round.
const TURNED = /\b(loss(es)?|costs?|minimi[sz]e[sd]?|pay-?offs? (to|for) (the )?(second|column|player (2|ii|b))|(player (1|i|a)|first player)\b[^.]{0,30}\bcolumns?)\b/i;
// More than this is asked, so the table alone can't answer it.
const PARTS = /(^|\s)\(?(b|ii|2)\)\s/i;
// The 1 in d1, \delta_{1} or player 1 is a name and not a payoff.
const numbersIn = (text) => (text.replace(/\b(player|row|column|question|table|figure)\s+\d+/gi, '$1').replace(/[−–]/g, '-').replace(/-\s+(?=\d)/g, '-').match(/(?<![\p{L}\d_.]|_\{)-?\d+(?:\.\d+)?/gu) || []).map(Number);

// The table's numbers have to be in the question, in the same order. Otherwise something was copied wrongly.
export function copied(table, question) {
  const there = numbersIn(question);
  let at = 0;
  return table.flat(2).every((n) => { at = there.indexOf(n, at) + 1; return at > 0; });
}

// The whole worked answer to a question about a payoff table, or null. `talk` asks the free model, and `maths` is mathsProblems.
export async function solveGame(question, { talk, maths }) {
  if (!GAME.test(question) || PARTS.test(question) || numbersIn(question).length < 4) return null;
  const kind = KINDS[(await talk.shaped(askKind(question)))?.task];
  if (!kind || (kind === 'zero' && TURNED.test(question))) return null;
  const table = (await talk.shaped(askTable(question, kind)))?.rows;
  if (!table || table.length < 2 || table[0].length < 2 || table.some((r) => r.length !== table[0].length) || !copied(table, question)) return null;
  const text = kind === 'zero' ? zeroSumAnswer(table) : dominatedAnswer(table, { strict: /strict/i.test(question) && !/weak/i.test(question), equilibrium: /equilibri/i.test(question) });
  return text && !maths(text).length ? text : null;
}
