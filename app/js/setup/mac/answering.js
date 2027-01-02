// Gets one worked answer from the free model, with an answer to every part of the question, and leaves the judging of it to
// whoever asked.
import { oddYear, plainly } from './course.js';
import { wrongSums } from './sums.js';
import * as w from './writing.js';

// The labels of a question's parts, as in ['a', 'b', 'c'], or none when it has no parts.
export function partsOf(question) {
  const out = [];
  for (const [, letter] of question.matchAll(/(?:^|\s)\(?([a-z])\)(?=\s|$)/g)) if (letter === 'abcdefghijklmnop'[out.length]) out.push(letter);
  return out.length > 1 ? out : [];
}
// The parts an answer never gets to. Saying only what one comes to, on the last line, is not an answer to it.
export const missingParts = (answer, parts) => parts.filter((p) => !new RegExp(`(?:^|\\n|\\s)[#*_ ]*(?:part\\s+)?\\(?${p}[).:]`, 'i').test(w.beforeFinal(answer)));

// Some start on the first part without saying so, and name only the others.
const firstNamed = (text, parts) => (parts.length > 1 && missingParts(text, parts).join() === parts[0] && new RegExp(`^[\\s\\S]{60,}?\\n[#*_ ]*\\(?${parts[1]}[).:]`, 'i').test(text) ? `(${parts[0]}) ${text}` : text);

// What the last line says each part comes to, "(a) 4 J; (b) 5 m", as a Map of the part to that, or null when it can't be told.
function byPart(final, parts) {
  const marks = [...final.matchAll(/(?:^|(?<=[\s;,.]))[*_]*(?:part\s+)?\(?([a-z])\)[*_:]*/gi)].filter((m) => parts.includes(m[1].toLowerCase()));
  if (!marks.length || final.slice(0, marks[0].index).trim()) return null;
  return new Map(marks.map((m, k) => [m[1].toLowerCase(), final.slice(m.index, marks[k + 1]?.index).replace(/[\s;,]+$/, '').trim()]));
}

// Some end every part with a line for its answer. They become one, at the end.
function oneLast(said, parts) {
  const lines = [...said.matchAll(/^[ *_#]*ANSWER[ *_]*:[ *_]*(.*)$/gm)];
  if (lines.length < 2 || !parts.length) return said;
  const all = new Map();
  const gone = [];
  for (const m of lines) { const each = byPart(m[1], parts); if (each) { gone.push(m); for (const [p, x] of each) all.set(p, x); } }
  if (!gone.includes(lines.at(-1)) || !all.size) return said;
  const rest = gone.reduceRight((text, m) => text.slice(0, m.index) + text.slice(m.index + m[0].length), said);
  return `${rest.replace(/\n{3,}/g, '\n\n').trim()}\n\nANSWER: ${parts.flatMap((p) => all.get(p) || []).join('; ')}`;
}

// { text, final } as the student would see it, with `text` '' when it can't be shown. `slip` is set when a sum in it doesn't
// come out, or a year in it isn't in the pages. `ask` is { question, intro, before, name, pages, notes, think }.
export const slips = (text, { question, intro, before, pages }) => wrongSums(text).length > 0 || (!!pages && oddYear(text, [question, intro, before, pages].join('\n')));
export async function workOut(tools, ask, seed) {
  const got = await whole(tools, ask, seed);
  return { ...got, slip: slips(got.text, ask) };
}
async function whole({ reply, maths }, ask, seed) {
  const parts = partsOf(ask.question);
  const one = async (only) => {
    const got = await reply(w.askAnswer({ ...ask, parts: only, all: only.length === parts.length, seed }));
    if (got.ok) got.text = oneLast(got.text, only);
    if (got.ok && ask.pages) got.text = plainly(got.text);
    const text = got.ok ? firstNamed(w.safe(w.shown(got.text, ask.question)), only) : '';
    // With an earlier question beside it, some answer that one first and call this one (c).
    const other = ask.before && !parts.length && missingParts(text, ['a', 'b']).length < 2;
    return text && !other && !maths(text).length && !w.bare(text) ? { text, final: w.finalOf(got.text) } : { text: '', final: '' };
  };
  const first = await one(parts);
  const left = first.text ? missingParts(first.text, parts) : [];
  if (!left.length || left.length === parts.length) return first;
  // It stopped early, so the parts it left out are asked for by themselves.
  const rest = await one(left);
  if (!rest.text) return rest;
  const name = (words, list) => (list.length && missingParts(words, list).length === list.length ? `(${list[0]}) ${words}` : words);
  // The last line says what every part comes to, and often did already.
  // When it did, the part that was worked out after that is right and the line was a guess.
  const guess = byPart(first.final, parts);
  const kept = guess && parts.filter((p) => !left.includes(p)).flatMap((p) => guess.get(p) || []).join('; ');
  const final = kept ? `${kept}; ${name(rest.final, left)}` : missingParts(first.final, left).length ? `${first.final} ${name(rest.final, left)}` : first.final;
  return { text: [w.beforeFinal(first.text), name(w.beforeFinal(rest.text), left), w.shown(`ANSWER: ${final}`)].join('\n\n'), final };
}
