// Reads what an AI sends back. The form is plain text with KEYWORDS, not JSON, because maths is full of
// backslashes, which AIs get wrong in JSON. app/setup/guide.md teaches it.
const KEYS = ['REPLY', 'TOPIC', 'SUBTOPIC', 'GOAL', 'PAGES', 'SKIP', 'QUIZ', 'QUESTION', 'LINES', 'AREA', 'SOLUTION AREA', 'SOLUTION', 'TEXT', 'OFFICIAL', 'ANSWER', 'CHECK'];
const LINE = new RegExp(`^\\s*(?:\\*\\*|__)?(${KEYS.join('|')})(?:\\*\\*|__)?\\s*(?::\\s*(?:\\*\\*|__)?\\s*(.*)|)$`);
const LONG = new Set(['TEXT', 'OFFICIAL', 'ANSWER', 'QUIZ']);

// From the last REPLY line to the last END line, whatever is said around them. Code in a question can have
// its own code block, or an END of its own, so neither can be what stops the reading.
function inside(text) {
  const lines = String(text).replace(/\r/g, '').replace(/\u00a0/g, ' ').split('\n');
  const from = lines.findLastIndex((l) => /^\s*(\*\*)?REPLY\s*(\*\*)?\s*:/.test(l));
  const to = lines.findLastIndex((l) => /^\s*(\*\*)?END(\*\*)?\s*:?\s*$/.test(l));
  return { lines: lines.slice(Math.max(0, from), to > from ? to : undefined), ended: to > from };
}

// A list of { key, value }. Text, answers and quizzes carry on over the lines that follow.
export function readReply(text) {
  const out = [];
  const { lines, ended } = inside(text);
  for (const line of lines) {
    const m = LINE.exec(line);
    // Only a key with a long value may stand without a colon.
    if (m && (m[2] !== undefined || LONG.has(m[1]))) {
      out.push({ key: m[1], value: (m[2] || '').replace(/\*\*\s*$/, (s) => (LONG.has(m[1]) ? s : '')) });
    } else if (LONG.has(out.at(-1)?.key)) out.at(-1).value += `\n${line}`;
  }
  if (ended) out.push({ key: 'END', value: '' });
  return out.map((x) => ({ ...x, value: x.value.trim() }));
}

// "3-6, 9" as [[3, 6], [9, 9]], or null when it isn't that. Letters in front, as in Q3-Q6, are allowed.
export function ranges(text, letter = '') {
  const mark = letter ? `${letter}?` : '';
  const out = [];
  for (const bit of text.replace(/\bto\b/g, '-').split(/,|;|\band\b/)) {
    const m = new RegExp(`^\\s*${mark}\\s*(\\d+)(?:\\s*[-–—]\\s*${mark}\\s*(\\d+))?\\s*$`, 'i').exec(bit);
    if (!m) return null;
    const [a, b] = [Number(m[1]), Number(m[2] ?? m[1])];
    if (b < a) return null;
    out.push([a, b]);
  }
  return out;
}

export function areaOf(text) {
  const m = /^\D*(\d+)\D+?(\d+(?:\.\d+)?)\s*%?\s*(?:-|–|—|to)\s*(\d+(?:\.\d+)?)\s*%?\s*$/.exec(text);
  if (!m) return null;
  const [page, from, to] = m.slice(1).map(Number);
  return from < to && to <= 100 ? { page, from, to } : null;
}

export const isNone = (text) => /^(none|no|n\/a|-)?\.?$/i.test(text);
