// What the course's own pages say about a question. The free model knows how to work something out without them, but not what
// a chronicle says or what a historian argued, so a question of words comes with the pages it is about.

// Whether a question is about what something says or means, and not a sum, a formula or code.
export const wordy = (text) => !/[$`=]|\\[a-z]|\d\s*[+×*/^]\s*\d|\b(?:calculate|compute|evaluate|simplify|differentiate|integrate|solve|prove|derive)\b|\bshow that\b/i.test(text);

const DULL = new Set('about after also answer because been before both could does each from give have into more most much only other question should some such than that their them then there these they this those very were what when where which while will with would your'.split(' '));
const words = (text) => new Set((text.toLowerCase().match(/\p{L}{4,}/gu) || []).filter((x) => !DULL.has(x)).map((x) => x.replace(/(?:ies|es|s|ed|ing)$/, '')));

// The pages nearest to a question, in their own order, up to `most` letters. A word that few pages have counts for more.
export function nearest(pages, question, most = 5000) {
  const full = pages.filter((p) => p.trim());
  if (full.join('\n\n').length <= most) return full.join('\n\n');
  const has = full.map(words);
  const asked = [...words(question)].map((x) => ({ x, n: has.filter((s) => s.has(x)).length })).filter((a) => a.n);
  const score = has.map((s) => asked.reduce((sum, { x, n }) => sum + (s.has(x) ? Math.log(1 + full.length / n) : 0), 0));
  const order = full.map((_, i) => i).sort((a, b) => score[b] - score[a] || a - b);
  const taken = [];
  let left = most;
  for (const i of order) if (!taken.length || full[i].length <= left) { taken.push(i); left -= full[i].length; }
  return taken.sort((a, b) => a - b).map((i) => full[i]).join('\n\n').slice(0, most);
}
