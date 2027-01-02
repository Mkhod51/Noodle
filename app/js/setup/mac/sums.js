// Works out maths that is only numbers, without any model.
import { noCode } from '../code.js';

// What a choice that is only maths comes to, or null, with each letter in it standing for a number: "\frac{1}{2}", "0.5",
// "50\%" and "1 - 0.5" are the same choice, and so are "\frac{n(n-1)}{2}" and "n(n-1)/2".
export function worth(said, letters = () => NaN) {
  const inside = /^\s*\$[^$]+\$\s*\.?\s*$/.test(said);
  let t = said.replace(/\\\$|\$|,(?=\d{3})|\\[,;! ]|\\(left|right)|\s*\b(dollars|percent)\b/g, '').trim().replace(/−/g, '-').replace(/(\d) over (?=\d)/g, '$1/').replace(/×|\\times|\\cdot|·/g, '*').replace(/\\[dt]frac/g, '\\frac')
    // 200 000, and three and a half.
    .replace(/(\d) (?=\d{3}(?!\d))/g, '$1').replace(/(?<![\d.}^_])(\d+)\s*(\\frac\{(\d+)\}\{(\d+)\})/g, (all, whole, part, a, b) => (Number(a) < Number(b) ? `(${whole}+${part})` : all));
  const percent = /%$/.test(t);
  t = t.replace(/[%\\\s.]+$/, '').replace(/_\{?\w\}?|'/g, (m) => { const at = m.codePointAt(m.length > 2 ? 2 : 1); return at ? `~${at}~` : '~'; });
  // Words are not letters that stand for numbers.
  if (/[A-Za-z]{4}/.test(t.replace(/\\[a-z]+/g, '')) || (!inside && /[A-Za-z]{2}/.test(t.replace(/\\[a-z]+/g, '')))) return null;
  const parts = t.match(/\\[a-zA-Z]+|\d+(?:\.\d+)?|[A-Za-z](?:~\d*~?)*|[-+*/()^{}!]|\S/g) || [];
  let at = 0;
  const take = (what) => parts[at] === what && !!(at += 1);
  const closed = (open, close) => { if (!take(open)) return NaN; const v = sum(); return take(close) ? v : NaN; };
  const group = () => (parts[at] === '{' ? closed('{', '}') : one());
  const sum = () => { let v = product(); while ('+-'.includes(parts[at] || '?')) v = parts[at++] === '+' ? v + product() : v - product(); return v; };
  // Things side by side are multiplied.
  const product = () => {
    let v = signed();
    for (;;) {
      if (take('*')) v *= signed(); else if (take('/')) v /= signed(); else if (/^(\d|[A-Za-z]|\(|\\(frac|binom|sqrt))/.test(parts[at] || '')) v *= power(); else return v;
    }
  };
  const signed = () => (take('-') ? -signed() : take('+') ? signed() : power());
  const power = () => {
    let v = one();
    while (take('!')) v = Number.isInteger(v) && v >= 0 && v < 20 ? Array.from({ length: v }, (_, k) => k + 1).reduce((a, b) => a * b, 1) : NaN;
    return take('^') ? v ** (parts[at] === '{' ? group() : signed()) : v;
  };
  const one = () => {
    const p = parts[at];
    if (p === '(') return closed('(', ')');
    if (p === '{') return closed('{', '}');
    at += 1;
    if (p === '\\frac') { const a = group(); return a / group(); }
    if (p === '\\sqrt') return Math.sqrt(group());
    if (p === '\\binom') { const a = group(); const b = group(); return Number.isInteger(b) && b >= 0 && b < 50 ? Array.from({ length: b }, (_, k) => (a - k) / (k + 1)).reduce((x, y) => x * y, 1) : NaN; }
    return p && /^\d/.test(p) ? Number(p) : p && /^[A-Za-z]/.test(p) ? letters(p) : NaN;
  };
  const v = sum();
  return at === parts.length && Number.isFinite(v) ? v / (percent ? 100 : 1) : null;
}

// Finds sums that don't come out, such as "\frac{32}{96} = \frac{2}{3}", in what the free model wrote. On 520 answers written
// by people it flagged one, and that one was a slip. On 40 by the free model it flagged two, and both were wrong.

// Other kinds of arithmetic, where 5 + 4 can be 2.
export const OTHER = /\bmod(?:ulo|ular)?\b|\\[bp]?mod\b|congruent|\\mathbb\{?Z\}?_|\bbinary\b|\bhexadecimal\b|\bhex\b|\bboolean\b|\bxor\b/i;
const bits = (text) => { const n = text.match(/\d+(?:\.\d+)?/g) || []; return n.every((d) => /^[01]+$/.test(d)) && (n.some((d) => d.length > 1) || /^[01]$/.test(n.at(-1))); };
// Another kind of "=", only part of a sum, a whole number beside a fraction, or "/" with more than a number after it.
const SKIP = /\\approx|\\neq?\b|_\{?\d|\\equiv|\\begin|\\pm|\\not|\\[cl]?dots|\\infty|\d\s*\\[dt]?frac|\/\s*[\d.]+\s*(?:\\times|\\cdot|×|\*)/;
const BREAKS = /\\\\|\\implies|\\Rightarrow|\\iff|\\q?quad|\\text\{[^}]*\}|;|\\to\b|,(?!\d{3}\b)/;
// A number by itself, such as 0.67, 75\% or 1.2 \times 10^{3}. It may have been rounded, to this much either way.
const ALONE = /^-?[\d, ]*\d(?:\.(\d+))?\s*(?:(?:\\times|\\cdot|×)\s*10\^\{?(-?\d+)\}?)?\s*(\\?%)?\.?$/;
function rounded(said) {
  const [all, places, power, percent] = ALONE.exec(said) || [];
  return all === undefined ? null : places || power ? 0.51 * 10 ** ((Number(power) || 0) - (places?.length || 0) - (percent ? 2 : 0)) : 0;
}

// The same number, or as near as it was rounded to, each as [what was written, what it comes to]. People leave the % on or off.
export function agree([a, x], [b, y]) {
  const near = (v, w, either) => Math.abs(v - w) <= 1e-9 * Math.max(1, Math.abs(v)) || (either && (Math.abs(v - w) <= either || Math.abs(v - w) <= 0.006 * Math.abs(v)));
  const [p, q] = [rounded(a), rounded(b)];
  const either = Math.max(p || 0, q || 0) || (p === null && q === null && /\.\d/.test(a + b) ? 1e-9 : 0);
  return near(x, y, either) || (/%/.test(a) !== /%/.test(b) && (near(x * 100, y, either * 100) || near(x, y * 100, either * 100)));
}

// Each wrong "=" between two things that are only numbers, as [left, right].
export function wrongSums(words) {
  const text = noCode(words);
  const out = [];
  if (OTHER.test(text)) return out;
  const maths = [...text.matchAll(/\$\$([\s\S]+?)\$\$|\$([^$]+)\$/g)].flatMap((m) => (m[1] ?? m[2]).split(BREAKS));
  const plain = [...text.replace(/\$\$[\s\S]+?\$\$|\$[^$]+\$/g, ' ; ').matchAll(/(?<![\d.^/*+(:-]\s?|\b[A-Za-z]\s?|\w)\d[\d.]*(?:\s*[-−+×*/]\s*\d[\d.]*)+\s*=\s*\d+(?:\.\d+)?(?![\w/%:]|\.\d|\s*[-−+×*/^])/g)].map((m) => m[0]);
  for (const sum of [...maths, ...plain]) {
    if (SKIP.test(sum) || bits(sum)) continue;
    const sides = sum.replace(/&/g, '').split('=').map((s) => s.replace(/\\[,;:! ]/g, '').trim()).map((s) => [s, /[<>]|\\[lg]eq?\b/.test(s) ? null : worth(`$${s}$`)]);
    for (let k = 1; k < sides.length; k += 1) {
      const [left, right] = [sides[k - 1], sides[k]];
      // Two bare numbers, as in "then 0 = 1, a contradiction", and "rows 3 - 5 = 3 rows" aren't sums.
      if (left[1] === null || right[1] === null || (rounded(left[0]) !== null && rounded(right[0]) !== null) || (plain.includes(sum) && left[1] < 0)) continue;
      if (!agree(left, right)) out.push([left[0], right[0]]);
    }
  }
  return out;
}

// "3 > 4", said as if it were true. A proof can say that on purpose, so this is only for quizzes.
export const wrongOrder = (text) => [...text.replace(/\\gt?\b/g, '>').replace(/\\lt\b/g, '<').matchAll(/(?<![\w.^}/*+-]\s?)(-?\d+(?:\.\d+)?)\s*([<>])\s*(-?\d+(?:\.\d+)?)(?![\w./]|\s*[-+*/^])/g)].some(([, a, sign, b]) => (sign === '>' ? Number(a) <= Number(b) : Number(a) >= Number(b)));

// Chances, such as P(A \cap B), worked out from made-up chances of everything that A to H can do together. Two formulas that come
// to the same whatever those are, are the same formula.
const EVENTS = 'ABCDEFGH';
const LOTS = [7, 13, 29].map((by) => { const all = Array.from({ length: 256 }, (_, k) => 1 + ((k * k * by + k * 31 + by) % 97)); const total = all.reduce((a, b) => a + b); return all.map((v) => v / total); });
// Which of the 256 an event such as "A \cap B^c" covers, or null when it isn't one.
function covered(said) {
  const parts = said.replace(/\\(?:left|right|,|;| )/g, '').replace(/∩|\\cap|\\wedge|\band\b|,/g, '&').replace(/∪|\\cup|\\vee|\bor\b/g, '+').replace(/\\(?:bar|overline)\s*\{?([A-H])\}?|(?:\\neg|\\lnot|\bnot\b)\s*([A-H])/g, (_, a, b) => `${a ?? b}'`)
    .replace(/\^\{?(?:c|\\complement|\\prime)\}?|’/g, "'").replace(/\s+/g, '').match(/[A-H]|./g) || [];
  let at = 0;
  const one = () => {
    let got = null;
    if (parts[at] === '(') { at += 1; got = any(); if (parts[at] !== ')') return null; at += 1; } else if (EVENTS.includes(parts[at] || '?')) { const bit = 1 << EVENTS.indexOf(parts[at]); at += 1; got = (k) => (k & bit) > 0; }
    while (got && parts[at] === "'") { const was = got; at += 1; got = (k) => !was(k); }
    return got;
  };
  const both = () => { let got = one(); while (got && parts[at] && !'+)'.includes(parts[at])) { if (parts[at] === '&') at += 1; const [a, b] = [got, one()]; got = b && ((k) => a(k) && b(k)); } return got; };
  const any = () => { let got = both(); while (got && parts[at] === '+') { at += 1; const [a, b] = [got, both()]; got = b && ((k) => a(k) || b(k)); } return got; };
  const got = any();
  return got && at === parts.length ? got : null;
}
// What a formula of chances comes to on each of three tries, or null when there is something else in it.
const CHANCE = /(?:\bP|\\Pr|\\mathbb\{P\}|\\mathrm\{P\})\s*(?:\\left)?\(((?:[^()]|\([^()]*\))*?)(?:\\right)?\)/g;
export function chances(said) {
  if (said.search(CHANCE) < 0) return null;
  const out = LOTS.map((lot) => {
    let fine = true;
    const of = (is) => lot.reduce((n, v, k) => n + (is(k) ? v : 0), 0);
    const numbers = said.replace(CHANCE, (_, inside) => {
      const halves = inside.split(/\\mid|\\vert|\\given|\|/).map(covered);
      if (halves.includes(null) || halves.length > 2) { fine = false; return '0'; }
      const [what, given] = halves;
      return `(${(given ? of((k) => what(k) && given(k)) / of(given) : of(what)).toFixed(15)})`;
    });
    return fine ? worth(`$${numbers.replace(/\$/g, '')}$`) : null;
  });
  return out.includes(null) ? null : out;
}
