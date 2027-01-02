// Gets one worked answer from the free model, with an answer to every part of the question, and leaves the judging of it to
// whoever asked.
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

// { text, final } as the student would see it, with `text` '' when it can't be shown. `slip` is set when a sum in it doesn't
// come out. `ask` is { question, intro, before, name }.
export async function workOut(tools, ask, seed) {
  const got = await whole(tools, ask, seed);
  return { ...got, slip: wrongSums(got.text).length > 0 };
}
async function whole({ reply, maths }, ask, seed) {
  const parts = partsOf(ask.question);
  const one = async (only) => {
    const got = await reply(w.askAnswer({ ...ask, parts: only, all: only.length === parts.length, seed }));
    const text = got.ok ? w.safe(w.shown(got.text, ask.question)) : '';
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
  const final = missingParts(first.final, left).length ? `${first.final} ${name(rest.final, left)}` : first.final;
  return { text: [w.beforeFinal(first.text), name(w.beforeFinal(rest.text), left), w.shown(`ANSWER: ${final}`)].join('\n\n'), final };
}
