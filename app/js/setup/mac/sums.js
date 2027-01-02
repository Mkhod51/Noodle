// Works out maths that is only numbers, without any model.

// What a choice that is only maths comes to, or null, with each letter in it standing for a number: "\frac{1}{2}", "0.5",
// "50\%" and "1 - 0.5" are the same choice, and so are "\frac{n(n-1)}{2}" and "n(n-1)/2".
export function worth(said, letters = () => NaN) {
  const inside = /^\s*\$[^$]+\$\s*\.?\s*$/.test(said);
  let t = said.replace(/\\\$|\$|,(?=\d{3})|\\[,;! ]|\\(left|right)|\s*\b(dollars|percent)\b/g, '').trim().replace(/−/g, '-').replace(/×|\\times|\\cdot|·/g, '*').replace(/\\[dt]frac/g, '\\frac');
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

const places = (text) => /\.(\d+)(?!.*\.\d)/.exec(text)?.[1].length ?? null;
// Another kind of "=", or only part of a sum.
const SKIP = /mod|\\approx|\\neq?\b|_\{?\d|\\equiv|\\begin|\\pm|\\not|\\[cl]?dots|\\infty/;
const BREAKS = /\\\\|\\implies|\\Rightarrow|\\iff|\\q?quad|\\text\{[^}]*\}|;|\\to\b|,(?!\d{3}\b)/;

// The same number, or as near as the places it was rounded to.
function agree([a, x], [b, y]) {
  const gap = Math.abs(x - y);
  const rounded = Math.min(...[a, b].map((t) => places(t) ?? 99));
  return gap <= 1e-9 * Math.max(1, Math.abs(x)) || (rounded < 99 && (gap <= 0.51 * 10 ** -rounded || gap <= 0.006 * Math.abs(x)));
}

// Each wrong "=" between two things that are only numbers, as [left, right].
export function wrongSums(text) {
  const out = [];
  const maths = [...text.matchAll(/\$\$([\s\S]+?)\$\$|\$([^$]+)\$/g)].flatMap((m) => (m[1] ?? m[2]).split(BREAKS));
  const plain = [...text.replace(/\$\$[\s\S]+?\$\$|\$[^$]+\$/g, ' ; ').matchAll(/(?<![\d.^/*+(-]\s?|\b[A-Za-z]\s?|\w)\d[\d.]*(?:\s*[-−+×*/]\s*\d[\d.]*)+\s*=\s*\d+(?:\.\d+)?(?![\w/%]|\.\d|\s*[-−+×*/^])/g)].map((m) => m[0]);
  for (const sum of [...maths, ...plain]) {
    if (SKIP.test(sum)) continue;
    const sides = sum.replace(/&/g, '').split('=').map((s) => s.replace(/\\[,;:! ]/g, '').trim()).map((s) => [s, /[<>]|\\[lg]eq?\b/.test(s) ? null : worth(`$${s}$`)]);
    for (let k = 1; k < sides.length; k += 1) if (sides[k - 1][1] !== null && sides[k][1] !== null && !agree(sides[k - 1], sides[k])) out.push([sides[k - 1][0], sides[k][0]]);
  }
  return out;
}

// "3 > 4", said as if it were true. A proof can say that on purpose, so this is only for quizzes.
export const wrongOrder = (text) => [...text.replace(/\\gt?\b/g, '>').replace(/\\lt\b/g, '<').matchAll(/(?<![\w.^}/*+-]\s?)(-?\d+(?:\.\d+)?)\s*([<>])\s*(-?\d+(?:\.\d+)?)(?![\w./]|\s*[-+*/^])/g)].some(([, a, sign, b]) => (sign === '>' ? Number(a) <= Number(b) : Number(a) >= Number(b)));
