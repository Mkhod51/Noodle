// Keeps program code in a file laid out as code: its lines, its indents and nothing else. A PDF only says where each scrap is
// and whether its letters are all as wide as each other.

// How far apart the letters of each kind of code on a page are, and how wide one is: a Map of a font and its size to
// { step, letter }. LaTeX often spreads each word over more room than its letters need, with as much space before and after it
// as between them. A font that only says its letters are all as wide as each other is left out.
const kindOf = (b) => `${b.mono} ${Math.round(b.size * 2)}`;
export function pitches(bits) {
  const middle = (list) => list.sort((a, b) => a - b)[Math.floor(list.length / 2)];
  const kinds = new Map();
  for (const b of bits) if (b.mono && /^\S+$/.test(b.str || '')) { if (!kinds.has(kindOf(b))) kinds.set(kindOf(b), []); kinds.get(kindOf(b)).push({ n: b.str.length, w: b.to - b.at }); }
  // Whole lines of it, each as wide as its number of letters says.
  const even = (kind, step) => { const long = bits.filter((b) => b.mono && b.str?.length > 3 && kindOf(b) === kind); return long.length > 1 && long.every((b) => Math.abs((b.to - b.at) / b.str.length - step) < step * 0.015); };
  const out = new Map();
  for (const [kind, all] of kinds) {
    const many = all.filter((b) => b.n > 1);
    const letter = middle(all.filter((b) => b.n === 1).map((b) => b.w)) || middle(many.map((b) => b.w / b.n));
    const steps = many.map(({ n, w }) => letter + ((w - n * letter) * (n + 1)) / ((n - 1) * n));
    const step = middle([...steps]) || letter;
    if (letter > 0 && step > letter * 0.97 && steps.filter((x) => Math.abs(x - step) < step * 0.04).length >= steps.length * 0.7) out.set(kind, { letter, step, sure: many.length > 2 || even(kind, step) });
  }
  // Comments and keywords are often in a slanted or bold one, with too little of it on the page to tell by itself.
  const sizeOf = (kind) => kind.split(' ').at(-1);
  const sure = new Map([...out].filter(([, look]) => look.sure).map(([kind, look]) => [sizeOf(kind), look]));
  for (const kind of new Set(bits.filter((b) => b.mono).map(kindOf))) {
    const look = sure.get(sizeOf(kind));
    const mine = bits.filter((b) => b.mono && b.str.trim() && kindOf(b) === kind);
    if (!out.get(kind)?.sure && look && mine.filter((b) => Math.abs((b.to - b.at - look.letter) / look.step + 1 - b.str.length) < Math.max(0.3, b.str.length * 0.04)).length >= mine.length * 0.7) out.set(kind, look);
  }
  return out;
}
// The reader takes the room between spread letters for spaces. They go when what is left fits the scrap's width.
function unspread(str, width, { step, letter }) {
  const room = Math.round((width - letter) / step) + 1;
  if (!str.includes(' ') || str.length <= room) return str;
  const tight = str.replace(/ /g, '');
  // Some of its spaces are real. Those around brackets and dots are not.
  const mixed = str.replace(/ (?=[()[\].,:;])|(?<=[([.]) /g, '');
  return [tight, mixed, str].sort((a, b) => Math.abs(a.length - room) - Math.abs(b.length - room))[0];
}

// LaTeX sets code in the letters of the text around it unless it is told not to, each in the middle of a place of its own, so that
// "print" is read as "p r i n t". Marks the scraps of such lines as code, and adds how far apart their letters are to `looks`.
const APART = /(?<!\S)(?:[a-z] ){3,}[a-z](?!\S)/;
// As in "( 9 )" and "[ 0 ]".
const MARKS = /^(?=.*[A-Za-z\d])(?=.*[()[\]{}:;,])\S(?: \S){2,}$/;
export function markSpread(lines, looks) {
  const places = (b) => (b.to - b.at) / (b.size * 0.6);
  // Capitals are wider than their places.
  const near = (b, n) => Math.abs(places(b) - n) < 0.8 + 0.02 * n + 0.12 * (b.str.match(/[A-Z<>=+]/g) || []).length;
  const tight = (b) => b.str.replace(/ /g, '').length;
  const apart = (b) => (APART.test(b.str) || MARKS.test(b.str.trim())) && near(b, tight(b));
  const fits = (b) => !b.str.trim() || near(b, tight(b)) || near(b, b.str.length) || (places(b) > tight(b) && places(b) < b.str.length);
  const bare = lines.map((l) => l.bits.filter((b) => b.str.trim() && !(b.mono && looks.has(kindOf(b)))));
  const found = bare.map((bits) => bits.some(apart));
  // Code has words in it. Formulas on lines of their own are set apart as well.
  const said = bare.filter((_, k) => found[k]).map((bits) => bits.map((b) => b.str.replace(/ /g, '')).join(' '));
  if (said.length < 2 || said.filter((t) => /[a-z]{3}/.test(t)).length < said.length * 0.3) return;
  if (said.some((t) => /[−·×≤≥∈]/.test(t)) && !bare.some((bits) => bits.some((b) => APART.test(b.str)))) return;
  const size = Math.round(Math.max(...bare[found.indexOf(true)].map((b) => b.size)) * 2) / 2;
  // A short line between them, such as "x = 7", has nothing in it that is set apart.
  const beside = (k) => found[k - 1] || found[k + 1];
  for (let again = 0; again < 3; again += 1) bare.forEach((bits, k) => { if (!found[k] && beside(k) && bits.length && bits.some((b) => Math.abs(b.size - size) < 0.6) && bits.every((b) => b.size < size * 0.8 || fits(b))) found[k] = true; });
  bare.forEach((bits, k) => { if (found[k]) for (const b of bits) if (Math.abs(b.size - size) < 0.6) { b.mono = 'spread'; looks.set(kindOf(b), { letter: b.size * 0.42, step: b.size * 0.6, sure: true }); } });
}

// A line's scraps as code, { text, left, wide, number }, or null when they aren't. `bits` are { str, at, to, mono, size }, where `mono`
// is the font when its letters are all as wide as each other. `number` is the line's own number in the margin, and `looks` is
// pitches() for the page.
export function codeOf(bits, looks) {
  const said = bits.filter((b) => b.str.trim()).map((b) => {
    const look = b.mono && looks.get(kindOf(b));
    const wide = look ? look.step : (b.to - b.at) / b.str.length;
    const text = look ? unspread(b.str.trim(), b.to - b.at, look) : b.str.trim();
    const lead = b.str.length - b.str.trimStart().length;
    // A word is in the middle of its places.
    return { text, look, wide, to: b.to, at: b.at + lead * wide - (look ? (text.length * look.step - (b.to - b.at - (b.str.length - b.str.trim().length) * wide)) / 2 : 0) };
  }).sort((a, b) => a.at - b.at);
  const [first, next] = said;
  const number = first && /^\d{1,4}$/.test(first.text) && (!next || next.at - first.to > next.wide * 0.8) ? Number(first.text) : null;
  const own = number === null ? said : said.slice(1);
  if (!own.length) return number === null ? null : { text: '', left: null, wide: null, number, first };
  const long = (list) => list.reduce((n, b) => n + b.text.length, 0);
  const main = own.reduce((a, b) => (b.look && (!a || b.text.length > a.text.length) ? b : a), null);
  if (!main || long(own.filter((b) => b.look)) < long(own) * 0.8) return null;
  return { ...laid(own, main.wide), wide: main.wide, number, first };
}
function laid(bits, wide) {
  const left = bits[0].at;
  let text = '';
  for (const b of bits) text = text.padEnd(Math.round((b.at - left) / wide)) + b.text;
  // Some LaTeX draws the spaces in a string, and curls its quotes.
  return { text: text.replace(/−/g, '-').replace(/␣/g, ' ').replace(/[‘’]/g, "'").replace(/[“”]/g, '"'), left };
}

const LOOKS = /[;{}=()[\]<>#:]|^\s*(?:return|else|end|begin|if|for|while|do|then|import|select|from|where)\b/i;
// Whether the numbers that lines start with are the margin's: they count up by one, or only some lines have one, such as every
// fifth, and it is further left than any code. Others are part of the code.
function inMargin(run) {
  if (run.length > 2 && run.filter((c, k) => k && c.number !== null && c.number === run[k - 1].number + 1).length >= (run.length - 1) * 0.8) return true;
  const has = run.map((c, k) => ({ ...c, k })).filter((c) => c.number !== null);
  const edge = Math.min(...run.filter((c) => c.number === null).map((c) => c.left));
  return has.length > 0 && has.length * 2 <= run.length && has.every((c, i) => c.first.to < edge && (!i || c.number - has[i - 1].number >= c.k - has[i - 1].k));
}
// What each line of a page is as code, with the indents all counted from the same place, or null for the lines that aren't.
// `found` is codeOf() for each.
export function codeOn(found, sizes = []) {
  const out = found.map(() => null);
  const size = (k) => sizes[k] ?? 0;
  for (let from = 0; from < found.length; from += 1) {
    // The end of a sentence above numbered code isn't in it.
    if (!found[from]?.text || (found[from].number === null && found[from + 1]?.number === 1)) continue;
    let to = from;
    // A line with only its number on it is an empty line of the code.
    while (found[to + 1] && ((found[to + 1].text && Math.abs(size(to + 1) - size(from)) <= size(from) * 0.03) || (!found[to + 1].text && found[to + 1].number !== null && found[to + 2]))) to += 1;
    while (!found[to].text) to -= 1;
    const run = found.slice(from, to + 1);
    const full = run.filter((c) => c.text);
    if (full.length > 1 && full.filter((c) => LOOKS.test(c.text)).length >= full.length * 0.4) {
      const counted = inMargin(run);
      const put = run.map((c) => (counted || c.number === null || !c.text ? c : { ...c, left: c.first.at, text: `${c.number}${' '.repeat(Math.max(1, Math.round((c.left - c.first.to) / c.wide)))}${c.text}` }));
      const edge = Math.min(...put.filter((c) => c.text).map((c) => c.left));
      put.forEach((c, k) => { out[from + k] = c.text ? ' '.repeat(Math.round((c.left - edge) / c.wide)) + c.text : counted ? '' : String(c.number); });
    }
    from = to;
  }
  return out;
}

// What a line says, in the fullest way known.
export const saying = (l) => l.code ?? (l.maths || l.text);

// LaTeX draws the "_" of \texttt{count\_even} as a small rule, which isn't read, so only a gap is left. It is narrower than a space.
// `nameOf` gives the name of an item's font.
const PLAIN_TT = /(?:^|\+)cm(?:sl|i)?tt\d/i;
export function mendUnderscores(items, nameOf) {
  return items.map((i) => {
    if (!/[a-z\d] [a-z\d]/i.test(i.str || '') || !PLAIN_TT.test(nameOf(i.fontName) || '')) return i;
    const size = Math.hypot(i.transform[2], i.transform[3]);
    const spaces = i.str.match(/ /g).length;
    const gaps = i.width / size - (i.str.length - spaces) * 0.525;
    const lost = (spaces * 0.525 - gaps) / 0.165;
    const between = /(?<=[a-z\d]) (?=[a-z\d])/gi;
    return Math.abs(lost - i.str.match(between).length) < 0.3 ? { ...i, str: i.str.replace(between, '_') } : i;
  });
}

// LaTeX's text minus sits where "=" does in its font, and when that font is drawn as pictures the PDF says "=". It is then the only
// thing in the font, but for its star. `drawn(name)` says whether a font is pictures.
export function mendMinus(items, drawn) {
  const only = new Map();
  for (const i of items) if (i.str?.trim()) only.set(i.fontName, (only.get(i.fontName) ?? true) && /^[=*\s]+$/.test(i.str));
  const minus = new Set([...only].filter(([name, yes]) => yes && drawn(name)).map(([name]) => name));
  return minus.size ? items.map((i) => (minus.has(i.fontName) ? { ...i, str: i.str.replace(/=/g, '-') } : i)) : items;
}

const HOLD = (k) => `[CODE ${k}]`;
const HELD = /\\?\[CODE (\d+)\\?\]/g;
// Takes the code out of some lines, so that nobody has to type it out: { lines, blocks }, with [CODE 1] where the first was.
export function withoutCode(lines) {
  const out = [];
  const blocks = [];
  for (const l of lines) {
    if (l.code === undefined) { out.push(l); continue; }
    if (out.at(-1)?.held) blocks.at(-1).push(l.code); else { blocks.push([l.code]); out.push({ text: HOLD(blocks.length), held: true }); }
  }
  return { lines: out, blocks: blocks.map(square) };
}
// Without the indent they all have.
function square(list) {
  const edge = Math.min(...list.filter((t) => t.trim()).map((t) => t.length - t.trimStart().length));
  return list.map((t) => t.slice(edge)).join('\n').replace(/^\n+|\s+$/g, '');
}
// Whether every piece of code is still in its place.
export const keepsCode = (text, blocks) => [...text.matchAll(HELD)].map((m) => Number(m[1])).join() === blocks.map((_, k) => k + 1).join();
export const withCode = (text, blocks) => text.replace(HELD, (_, k) => `\n\n\`\`\`\n${blocks[k - 1]}\n\`\`\`\n\n`).replace(/\n{3,}(?=```)|(?<=```)\n{3,}/g, '\n\n').trim();
// What some lines say, with code between lines of ```.
export function withListings(lines) {
  const { lines: out, blocks } = withoutCode(lines);
  return out.map((l) => (l.held ? `\`\`\`\n${blocks.shift()}\n\`\`\`` : saying(l))).join('\n');
}
// The words without any code in them.
export const noCode = (text) => text.replace(/(```|~~~)[\s\S]*?(?:\1|$)|`[^`\n]*`/g, ' ');
