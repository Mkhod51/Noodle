// A quiz question on program code has to show the code, because the student may not have the page open. The free model writes
// "How many times does this loop run?" and leaves it at that, so the code it means is found here and put under the question.

const BLOCK = /```\n([\s\S]*?)\n```/g;
const blocksIn = (pages) => [...pages.matchAll(BLOCK)].map((m) => m[1]);
const THING = '(?:loops?|code|programs?|functions?|methods?|snippets?|scripts?|quer(?:y|ies)|class(?:es)?|listings?|recursion|algorithms?)';
// "this loop", "the code above", or a program nobody has shown.
const POINTS = new RegExp(`\\b(?:this|following|given|these|above) (?:\\w+ )?${THING}\\b|\\b${THING} (?:above|below|shown|provided|given)\\b|\\bthe (?:code|snippet|script|listing)\\b`, 'i');
const COMMON = new Set('if else elif for while do return def class function int float double char bool boolean string str list dict set tuple void var let const new in and or not is true false none null print println printf len range append import from with as try except select where group order by join on table insert into values update delete create public private static main self this end then'.split(' '));
const names = (code) => new Set((code.match(/[A-Za-z_]\w*/g) || []).filter((n) => !COMMON.has(n.toLowerCase())));
const numbers = (text) => new Set(text.match(/\d+(?:\.\d+)?/g) || []);

// The names out of the code that a question talks about. An English word counts only when it's plain that it is a name.
function named(ask, all) {
  return [...all].filter((n) => {
    const own = n.replace(/[$\\]/g, '');
    if (new RegExp(`\`[^\`]*\\b${own}\\b[^\`]*\`|\\b${own}\\s?\\(`).test(ask)) return true;
    if (own.length < 3) return false;
    return /[_\d]|[a-z][A-Z]/.test(own) ? new RegExp(`\\b${own}\\b`).test(ask) : new RegExp(`\\b(?:variables?|functions?|methods?|value of|calling|call to|what (?:is|does)|returned by) (?:the )?['"‘“]?${own}\\b|['"‘“]${own}['"’”]|\\b${own} (?:end|hold|start|store)s?\\b`).test(ask);
  });
}

// Enough code in the question's own words to do without more.
const ownCode = (ask) => [...ask.matchAll(/`([^`]*)`/g)].some((m) => m[1].length >= 15);
// Whether a question talks about code that it doesn't show, going by its words alone. "The following functions" may be in a maths quiz.
export const wantsCode = (ask) => !/```/.test(ask) && !ownCode(ask) && /\b(?:this|following|given|above) (?:piece of )?(?:code|snippet|script|listing|program|(?:for |while )?loop)\b|\b(?:code|snippet|script|listing|program|loop) (?:above|below|shown|provided)\b/i.test(ask);

// The question with the code it is about under it, or as it was. `pages` has code between lines of ```.
export function withItsCode(q, pages) {
  if (/```/.test(q.ask)) return q;
  const blocks = blocksIn(pages);
  const points = wantsCode(q.ask) || (!ownCode(q.ask) && POINTS.test(q.ask));
  const about = named(q.ask, new Set(blocks.flatMap((b) => [...names(b)])));
  if (!blocks.length || (!points && !about.length)) return q;
  // Code of its own, such as "After b = a[:]", is enough.
  if (!points && (ownCode(q.ask) || /\w\s?=\s?\S/.test(q.ask))) return q;
  const told = `${q.ask} ${q.why} ${q.right}`;
  const score = (b) => about.filter((n) => names(b).has(n)).length * 4 + [...names(b)].filter((n) => !/^[aI]$/.test(n) && new RegExp(`\\b${n}\\b`).test(told)).length * 2 + [...numbers(b)].filter((n) => numbers(told).has(n)).length;
  const marks = blocks.map(score);
  const best = Math.max(...marks);
  if (!best || marks.filter((m) => m === best).length > 1) return blocks.length === 1 ? put(q, blocks[0]) : q;
  return put(q, blocks[marks.indexOf(best)]);
}
const put = (q, block) => ({ ...q, ask: `${q.ask.replace(new RegExp(`\\b(${THING}) above\\b`, 'i'), '$1 below')}\n\n\`\`\`\n${block}\n\`\`\`` });

// A question's words without its code, and its code.
export const parted = (ask) => [ask.replace(BLOCK, '').replace(/`/g, '').trim(), blocksIn(ask).join('\n')];
