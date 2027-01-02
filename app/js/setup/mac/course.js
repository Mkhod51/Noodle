// What the course's own pages say about a question. The free model knows how to work something out without them, but not what
// a chronicle says or what a historian argued, so a question of words comes with the pages it is about.

// Whether a question is about what something says or means, and not a sum, a formula or code.
export const wordy = (text) => !/[$`=]|\\[a-z]|\d\s*[+×*/^]\s*\d|\b(?:calculate|compute|evaluate|simplify|differentiate|integrate|solve|prove|derive)\b|\bshow that\b/i.test(text);

// Whether its answer is to be told in prose, and not worked out. "Find the largest flow when the arcs hold 5, 3 and 4" has no formula in
// it but is a calculation, so a number that isn't a year, a mark or the number of something on paper makes it one.
const COUNTED = /^\s*(?:(?:question|exercise|problem|q)\.?\s*)?\d+(?:\.\d+)*[.):]?(?=\s)|[[(]\s*\d+\s*(?:marks?|points?)?\s*[\])]|\b(?:source|chapter|week|question|section|figure|document|extract|part|act|scene|line|article|lecture)s?\s+\d+(?:\.\d+)*(?:\s*(?:,|and|to|-)\s*\d+)*|\b(?:1\d|20)\d\d(?:s\b|(?!\d))|\b\d{1,2}(?:st|nd|rd|th)\b|\b\d{1,2}(?= (?:january|february|march|april|may|june|july|august|september|october|november|december)\b)/gi;
export const telling = (text) => wordy(text) && !/\d/.test(text.replace(COUNTED, ' ')) && !/\b(?:find|work out|determine|construct|draw|how many|how much|how likely|what (?:fraction|share|proportion|percentage)|probability|ratio)\b/i.test(text);

const DULL = new Set('about after also answer because been before both could does each from give have into more most much only other question should some such than that their them then there these they this those very were what when where which while will with would your'.split(' '));
const words = (text) => new Set((text.toLowerCase().match(/\p{L}{4,}/gu) || []).filter((x) => !DULL.has(x)).map((x) => x.replace(/(?:ies|es|s|ed|ing)$/, '')));

// A page in pieces of some lines each, so that one paragraph that matters doesn't need its whole page.
// Code is never cut in two.
function pieces(page, size = 600) {
  const out = [''];
  let code = false;
  for (const line of page.split('\n')) {
    if (out.at(-1).length > size && !code) out.push('');
    out[out.length - 1] += `${out.at(-1) && '\n'}${line}`;
    if (line.trim().startsWith('```')) code = !code;
  }
  return out.filter((x) => x.trim());
}

// Pages too long to read at once, as three stretches from their start, middle and end, so that a quiz isn't only about how they
// start. Another `turn` gives other stretches.
export function stretches(text, most = 6000, turn = 0) {
  if (text.length <= most) return text;
  const all = pieces(text, 300);
  const size = most / 3;
  const at = (k) => Math.floor((((k + turn * 0.4) % 3) / 3) * text.length);
  const taken = new Set();
  for (const k of [0, 1, 2]) {
    let [from, used] = [0, 0];
    for (const [i, x] of all.entries()) {
      if (from >= at(k) && used + x.length <= size && !taken.has(i)) { taken.add(i); used += x.length; } else if (used) break;
      from += x.length + 1;
    }
  }
  return [...taken].sort((a, b) => a - b).map((i, n, list) => `${n && list[n - 1] !== i - 1 ? '…\n' : ''}${all[i]}`).join('\n');
}

// What `own`, the pages a question belongs to, and `others` in the module say about it, in their own order, up to `most` letters.
// Its own pages go in whole when they fit. From the others come only the pieces with a word of the question that few have.
export function nearest(own, question, others = [], most = 6000) {
  const mine = own.filter((p) => p.trim());
  const room = others.length ? most * 0.7 : most;
  const whole = mine.join('\n\n').length <= room;
  const all = [...mine.flatMap((p) => (whole ? [{ text: p, mine: true }] : pieces(p).map((text) => ({ text, mine: true })))), ...others.flatMap((p) => pieces(p).map((text) => ({ text })))];
  for (const x of all) x.has = words(x.text);
  const asked = [...words(question)].map((x) => ({ x, n: all.filter((a) => a.has.has(x)).length })).filter((a) => a.n);
  const few = Math.max(3, all.length / 15);
  for (const a of all) {
    a.score = asked.reduce((sum, { x, n }) => sum + (a.has.has(x) ? Math.log(1 + all.length / n) : 0), 0);
    a.rare = asked.some(({ x, n }) => n <= few && a.has.has(x));
  }
  const taken = new Set();
  let used = 0;
  const take = (list, upTo) => { for (const a of list) if (!used || used + a.text.length <= upTo) { taken.add(a); used += a.text.length + 2; } };
  const byScore = (list) => list.sort((a, b) => b.score - a.score);
  take(byScore(all.filter((a) => a.mine)), room);
  take(byScore(all.filter((a) => !a.mine && a.rare)), most);
  return all.filter((a) => taken.has(a)).map((a) => a.text).join('\n\n').slice(0, most);
}

// The course's words on a quiz question of `sub`, or none when it isn't a question of words. pagesOn([{ file, pages }]) gives each page's.
// One on a sheet or a paper has to be a question to tell about. It can be about several subtopics, so `mod` is given for the others
// to be looked through as well.
export async function courseOn(question, sub, pagesOn, mod = null) {
  if (!sub?.notes?.length || !question || !(mod ? telling : wordy)(question)) return '';
  const had = new Set(sub.notes.flatMap((n) => each(n)));
  const rest = (mod?.topics || []).filter((t) => !t.basic).flatMap((t) => t.subtopics).flatMap((s) => s.notes || [])
    .flatMap((n) => each(n).filter((k) => !had.has(k) && had.add(k)).map((k) => ({ file: n.file, pages: [Number(k.split('#').at(-1)), Number(k.split('#').at(-1))] })));
  return nearest(await pagesOn(sub.notes), question, rest.length ? await pagesOn(rest) : []);
}
// A little of what its own pages say about a sum or a proof, for the definition and the signs that the course uses.
export const notesOn = async (question, sub, pagesOn) => (sub?.notes?.length && question && !telling(question) ? nearest(await pagesOn(sub.notes), question, [], 1800) : '');
const each = ({ file, pages: [from, to] }) => Array.from({ length: to - from + 1 }, (_, i) => `${file}#${from + i}`);

// Whether an answer gives a year that nothing it went by has in it. The free model is often a year or two out.
export const oddYear = (answer, from) => (answer.match(/(?<![\d.,])(?:1\d|20)\d\d(?![\d.]*\d)/g) || []).some((y) => !from.includes(y));

// The free model keeps saying where it has something from, which the student doesn't see: "The text notes that wages rose". Most of
// that can go without changing anything else.
const PLACE = '(?:the|this|these|your) (?:(?:provided|given|supplied|course) )*(?:text|passage|extract|pages?|facts?|notes|material|course|source pack|summary)(?: (?:above|provided|given))?';
const SAYS = '(?:\\w+ly )?(?:say|state|explain|note|mention|describe|indicate|highlight|show|suggest|emphasi[sz]e)s?';
// The student doesn't know what Definition 3.1.1 is either.
const NUMBERED = '(?:the )?(?:definition|theorem|lemma|corollary|proposition|section|example|figure|chapter|page) \\d+(?:\\.\\d+)*';
const LEAD = new RegExp(`(^|[.!?:]\\s+|\\n\\s*)(?:(?:as (?:\\w+ly )?(?:noted|described|stated|mentioned|explained|discussed|shown|outlined|highlighted|indicated) in|according to|based on) (?:${PLACE}|${NUMBERED})|as ${PLACE} ${SAYS}),\\s+(\\S)`, 'gi');
const THAT = new RegExp(`(^|[.!?:]\\s+|\\n\\s*|,\\s+(?:(?:and|but|while|although|whereas|because)\\s+)?)${PLACE} ${SAYS} that (\\S)`, 'gi');
const starts = (_, before, first) => before + (before.startsWith(',') ? first : first.toUpperCase());
export const plainly = (answer) => answer.replace(LEAD, starts).replace(THAT, starts);

// What is left of it.
export const quotesPages = (answer) => /\b(?:provided|given|supplied) (?:text|pages?|passage|material|extracts?)\b|\b(?:the|this) (?:text|passage|extract)\b|\b(?:the|these) pages? (?:\w+ly )?(?:say|state|explain|note|mention|describe|indicate)s?\b|\bthe course (?:\w+ly )?(?:says|states|explains|notes|mentions|describes)\b|\b(?:according to|based on|in) the (?:pages?|course)\b|\bcourse (?:material|pages?|summary|text)\b|\bthe (?:provided |given )?facts (?:above|given|provided|say|state|show)\b|\bsource pack\b/i.test(answer);
