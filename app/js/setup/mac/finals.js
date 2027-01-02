// Some official answers are only what each part comes to, "(a) 10.8 J (b) 7.34 m", with no working. The free model works the
// question out by itself then, and its working is only kept when it comes to the same, which says more than any other check.
import { agree } from './sums.js';

const LABEL = /(?:^|(?<=[\s;,]))(?:\(?[a-z]{1,4}\)|\d{1,2}[.)])(?=\s|$)/g;
// Units, with their powers, which are not part of a number.
const UNITS = /\\(?:mathrm|text|textrm|mathit|operatorname|si|unit|SI)\{(?:[^{}]|\{[^{}]*\})*\}(?:\^\{?-?\d+\}?)?|(?<!\\)\b[A-Za-zµΩ]{1,4}\s*\^\{?-?\d+\}?/g;

// Whether an official answer says only what each part comes to, in numbers or maths. A few words may be all there is to say.
export function onlyFinals(official) {
  const text = official.replace(/^#.*$/gm, '').trim();
  if (!/[\d$]/.test(text.replace(LABEL, ' ')) || /```|\|/.test(text)) return false;
  const parts = Math.max(1, (text.match(LABEL) || []).length);
  const words = (text.replace(UNITS, ' ').replace(/\\[a-zA-Z]+/g, ' ').match(/[A-Za-z]{3,}/g) || []).length;
  const steps = /(?:=|\\approx|≈)[^$\n,;]*(?:=|\\approx|≈)|\\implies|\\Rightarrow/.test(text);
  return text.length <= 90 * parts && words <= 4 * parts && !steps;
}

// The numbers in an answer, as [what was written, what it comes to], without the ones in labels, units and indexes.
function numbers(text) {
  const t = text.replace(LABEL, ' ').replace(UNITS, ' ').replace(/_(?:\{[^{}]*\}|\w)/g, '').replace(/−|–(?=\d)/g, '-').replace(/\\[,;:! ]|[$*]|\\(?:left|right|boxed)\b/g, ' ');
  return [...t.matchAll(/\\[dt]?frac\{\s*(\d+(?:\.\d+)?)\s*\}\{\s*(\d+(?:\.\d+)?)\s*\}|(\d+)\s*\/\s*(\d+)(?![\d.])|(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?(?:\s*(?:\\times|×|\\cdot|x)\s*10\s*\^\s*\{?\s*(-?\d+)\s*\}?)?/g)]
    .map(([all, a, b, c, d, whole, part = '', power]) => (whole ? [`${whole}${part}${power ? ` \\times 10^{${power}}` : ''}`, Number(`${whole.replace(/,/g, '')}${part}e${power || 0}`)] : [all, Number(a ?? c) / Number(b ?? d)]))
    .filter(([, v]) => Number.isFinite(v));
}

// 13 where the official answer says 12.7: the same, said to fewer figures. One figure would say too little.
function shorter(v, [said, w]) {
  const figures = /^[\d.]+$/.test(said) ? said.replace('.', '').replace(/^0+/, '').length : 0;
  return figures >= 2 && Number(Math.abs(v).toPrecision(figures)) === w;
}

// Whether an answer comes to everything that the official one does, or null when that has no numbers to go by. Signs are left out,
// because "-12.7 J" and "12.7 J is lost" are the same. So are thousands and percent: 90 kN is 9.0 × 10^4 N.
export function reaches(answer, official) {
  const want = numbers(official);
  if (!want.length) return null;
  const got = numbers(answer);
  const scales = /\\?%|percent|\\(?:mathrm|text)\{\s*[kmMG]|\d\s*[kmMG][A-Z]/.test(answer + official) ? [1, 1000, 0.001, 100, 0.01] : [1];
  return want.every(([said, v]) => got.some(([also, w]) => scales.some((k) => ((k === 1 && agree([said, v], [also, w])) || (k === 1 && shorter(v, [also, w])) || Math.abs(v - w * k) <= 0.01 * Math.abs(v)))));
}
