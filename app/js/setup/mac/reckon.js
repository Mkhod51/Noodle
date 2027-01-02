// A calculator for the free model. It knows how to work something out but is bad at multiplying, so each sum in what it writes is
// worked out here as well. At the first one that is wrong the right number goes in, and the model carries on writing from there,
// so that everything after it uses the right number.
import { noCode } from '../code.js';
import { agree, OTHER, worth } from './sums.js';

const WORDS = /\\(?:text|mathrm|textrm|mbox|operatorname|textbf|mathbf|si|unit)\s*\{((?:[^{}]|\{[^{}]*\})*)\}(\s*\^\s*(?:\{[^{}]*\}|-?\d))?/g;
const ANGLE = '(-?\\d+(?:\\.\\d+)?)\\s*(?:\\^\\s*\\{?\\s*\\\\circ\\s*\\}?|°|\\\\degree)';
const TRIG = new RegExp(`\\\\(sin|cos|tan)\\s*(\\^\\s*\\{?2\\}?\\s*)?(?:\\\\left)?\\s*[({]?\\s*${ANGLE}\\s*(?:\\\\right)?\\s*[)}]?`, 'g');
const number = (v) => `(${v.toFixed(12)})`;

// What one side of an "=" comes to, with its units taken off and put in `unit`. `value` is null when it isn't only numbers.
export function side(given) {
  const unit = [];
  let t = given.replace(WORDS, (_, x, power = '') => {
    const u = x.replace(/\\[,;: ]|[\s~]/g, '');
    if (u) unit.push(u + power.replace(/[\s{}]/g, ''));
    return ' ';
  }).replace(/\\[,;:! ]|~/g, ' ').replace(/&/g, '');
  t = t.replace(TRIG, (_, name, squared, degrees) => number(Math[name]((degrees * Math.PI) / 180) ** (squared ? 2 : 1)));
  if (/\\circ|°/.test(t)) return { value: null, unit: unit.join(''), plain: t.trim() };
  t = t.replace(/\\pi\b/g, number(Math.PI));
  t = t.replace(/(?<![A-Za-z\\])(?:e\s*\^|\\exp\s*)\s*(?:\{([^{}]*)\}|\(([^()]*)\)|(-?\d+(?:\.\d+)?))/g, (all, a, b, c) => { const v = worth(`$${a ?? b ?? c}$`); return v === null ? all : number(Math.exp(v)); });
  t = t.replace(/\\ln\s*(?:\\left)?\s*(?:\(([^()]*?)(?:\\right)?\)|\{([^{}]*)\}|(\d+(?:\.\d+)?))/g, (all, a, b, c) => { const v = worth(`$${a ?? b ?? c}$`); return v > 0 ? number(Math.log(v)) : all; });
  return { value: t.trim() ? worth(`$${t.trim()}$`) : null, unit: unit.join(''), plain: t.trim() };
}

// The cells of a table are apart, and "& =" only lines sums up.
const BREAK = /&(?!\s*(?:=|\\approx|≈))|\\\\|\\implies|\\Rightarrow|\\Longrightarrow|\\iff|\\q?quad|\\therefore|(?<!\\)[;,](?!\d{3}\b)|\\to\b|\n|\\(?:begin|end)\{[a-z*]+\}/g;
const ODD = /\\neq?\b|[<>]|\\[lg]eq?\b|\\equiv|\\pm|\\not|\\[cl]?dots|\\infty|\||\b(?:rem|remainder)\b/;
const BARE = /^-?[\d, ]*\d(?:\.\d+)?$/;

// A number has to be right to its last place, give or take a little that was rounded before it. Anything else, nearly.
function fits([left, a], [right, b]) {
  const places = /^-?\d+\.(\d+)$/.exec(right)?.[1].length;
  return places ? Math.abs(a - b) <= 0.55 * 10 ** -places : agree([left, a], [right, b]) || Math.abs(a - b) <= 0.006 * Math.abs(a);
}

// The places between the breaks in some maths: [{ text, at }].
function pieces(text, at, rule) {
  const out = [];
  let from = 0;
  for (const m of text.matchAll(rule)) { out.push({ text: text.slice(from, m.index), at: at + from }); from = m.index + m[0].length; }
  out.push({ text: text.slice(from), at: at + from });
  return out;
}

// Sums in a sentence, outside of any maths: "2 × 9.8 × 3 = 58".
const SPOKEN = /(?<![\d.^/*+(:_=-]\s?|\b[A-Za-z]\s?|\w|[−×])\d[\d.]*(?:\s*[-−+×*/]\s*\d[\d.]*)+\s*[=≈]\s*-?\d+(?:\.\d+)?(?![\w/%:]|\.\d|\s*r(?:em|emainder)?\b|\s*[-−+×*/^=≈])/g;
const squeezed = (text) => text.replace(/[\s$*{}]|\\[,;:! ]/g, '').replace(/\\times|\\cdot|·/g, '×').replace(/\\approx|≈/g, '=');

// A single name, such as W_f, and nothing but the marks between two lots of maths.
const NAME = /^\\?[A-Za-z][\w\\{}']*$/;
const ONLY = /^[\s.$,;]*$/;

// The first sum that doesn't come out, as { from, to, value, left }: where its wrong side is, and what it should be. Or null.
// One that `given`, what the model was asked, has in it is being talked about and not worked out, such as a wrong choice.
// `quoted(text)` can know better than that whether a wrong side is somebody else's.
export function firstSlip(words, given = '', quoted = () => false) {
  if (OTHER.test(noCode(words))) return null;
  // Code keeps its place but says nothing.
  const text = words.replace(/```[\s\S]*?(?:```|$)|`[^`\n]*`/g, (m) => ' '.repeat(m.length));
  const had = squeezed(given);
  const maths = /\$\$([\s\S]+?)\$\$|\$([^$]+)\$/g;
  // "W = 2 × 3 × 4." and then "W = 26." is one sum over two lines.
  let last = null;
  const spoken = [...text.replace(maths, (m) => ';'.repeat(m.length)).matchAll(SPOKEN)];
  for (const m of [...text.matchAll(maths), ...spoken].sort((a, b) => a.index - b.index)) {
    if (spoken.includes(m)) {
      const [left, right] = m[0].split(/[=≈]/);
      const [a, b] = [side(left).value, side(right).value];
      // "Rows 3 - 5 = 3 rows" is not a sum.
      if (a === null || b === null || a < 0 || fits([left.trim(), a], [right.trim(), b]) || had.includes(squeezed(m[0])) || quoted(right)) continue;
      const from = m.index + m[0].length - right.trimStart().length;
      return { from, to: m.index + m[0].length, value: a, left };
    }
    const double = m[1] !== undefined;
    for (const sum of pieces(double ? m[1] : m[2], m.index + (double ? 2 : 1), BREAK)) {
      if (ODD.test(sum.text)) continue;
      const sides = pieces(sum.text, sum.at, /=|\\approx\b|≈|\\simeq\b/g).map((s) => ({ ...s, ...side(s.text) }));
      const [called] = sides;
      const again = last && sides.length > 1 && called.value === null && called.plain === last.name && ONLY.test(text.slice(last.end, sum.at));
      for (let k = 1; k < sides.length; k += 1) {
        const [a, b] = [again && k === 1 ? last : sides[k - 1], sides[k]];
        if (a.value === null || b.value === null || BARE.test(a.plain)) continue;
        if (fits([a.plain, a.value], [b.plain, b.value]) || (had && had.includes(squeezed(`${a.text}=${b.text}`))) || quoted(b.text)) continue;
        // 4774 J = 4.774 kJ is the same.
        const scale = Math.log10(Math.abs(a.value / b.value));
        if ((a.unit || b.unit) && Math.abs(scale - Math.round(scale)) < 0.003) continue;
        const lead = b.text.match(/^\s*/)[0].length;
        return { from: b.at + lead, to: b.at + b.text.trimEnd().length, value: a.value, left: a.plain };
      }
      const end = sides.at(-1);
      last = sides.length > 1 && called.value === null && NAME.test(called.plain) ? { ...end, name: called.plain, end: end.at + end.text.length } : null;
    }
  }
  return null;
}

// A number as the model would write it: whole, a fraction after fractions, or to four figures.
export function figure(value, left = '') {
  const big = Math.abs(value);
  if (Math.abs(value - Math.round(value)) < 1e-9 * Math.max(1, big)) return String(Math.round(value));
  if (/\\[dt]?frac|\//.test(left) && !/\d\.\d/.test(left)) {
    for (let d = 2; d <= 2000; d += 1) { const n = big * d; if (Math.abs(n - Math.round(n)) < 1e-9 * d) return `${value < 0 ? '-' : ''}\\frac{${Math.round(n)}}{${d}}`; }
  }
  if (big >= 1e7 || big < 1e-4) { const p = Math.floor(Math.log10(big)); return `${Number((value / 10 ** p).toPrecision(4))} \\times 10^{${p}}`; }
  return String(Number(value.toPrecision(Math.max(4, Math.ceil(Math.log10(big)) + 1))));
}

// Asks, and puts each wrong sum right until there are none. `ask` takes a body, whose `start` is what the reply starts with.
export async function reckoned(ask, body, most = 12) {
  const given = (body.messages || []).flatMap((m) => m.parts || []).map((p) => p.text || '').join('\n');
  let got = await ask(body);
  for (let n = 0; got.ok && n < most; n += 1) {
    const slip = firstSlip(got.text, given);
    if (!slip) break;
    const start = got.text.slice(0, slip.from) + figure(slip.value, slip.left);
    const more = await ask({ ...body, kind: 'more', think: false, start });
    if (!more.ok) break;
    got = { ...more, text: start + more.text };
  }
  return got;
}
