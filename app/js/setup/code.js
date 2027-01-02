// Keeps program code in a file laid out as code: its lines, its indents and nothing else. A PDF only says where each scrap is
// and whether its letters are all as wide as each other.

// A line's scraps as code, { text, left, wide, number }, or null when they aren't. `bits` are { str, at, to, mono }. `number` is the
// line's own number in the margin.
export function codeOf(bits) {
  const said = bits.filter((b) => b.str.trim()).map(({ str, at, to, mono }) => { const wide = (to - at) / str.length; return { text: str.trim(), at: at + (str.length - str.trimStart().length) * wide, to, wide, mono }; }).sort((a, b) => a.at - b.at);
  const [first, next] = said;
  const number = first && /^\d{1,4}$/.test(first.text) && (!next || next.at - first.to > first.wide * 0.8) ? Number(first.text) : null;
  const own = number === null ? said : said.slice(1);
  const long = (list) => list.reduce((n, b) => n + b.text.length, 0);
  if (!own.length) return number === null ? null : { text: '', left: null, wide: null, number, first };
  if (long(own.filter((b) => b.mono)) < long(own) * 0.8) return null;
  const wide = own.map((b) => b.wide).sort((a, b) => a - b)[Math.floor(own.length / 2)];
  if (!(wide > 0)) return null;
  return { ...laid(own, wide), wide, number, first };
}
function laid(bits, wide) {
  const left = bits[0].at;
  let text = '';
  for (const b of bits) text = text.padEnd(Math.round((b.at - left) / wide)) + b.text;
  return { text, left };
}

const LOOKS = /[;{}=()[\]<>#:]|^\s*(?:return|else|end|begin|if|for|while|do|then|import|select|from|where)\b/i;
// What each line of a page is as code, with the indents all counted from the same place, or null for the lines that aren't.
// `found` is codeOf() for each.
export function codeOn(found) {
  const out = found.map(() => null);
  for (let from = 0; from < found.length; from += 1) {
    if (!found[from]?.text) continue;
    let to = from;
    // A line with only its number on it is an empty line of the code.
    while (found[to + 1] && (found[to + 1].text || (found[to + 1].number !== null && found[to + 2]))) to += 1;
    while (!found[to].text) to -= 1;
    const run = found.slice(from, to + 1);
    const full = run.filter((c) => c.text);
    if (full.length > 1 && full.filter((c) => LOOKS.test(c.text)).length >= full.length * 0.4) {
      // Numbers that count up by one are the margin's. Others are part of the code.
      const counted = run.filter((c, k) => k && c.number !== null && c.number === run[k - 1].number + 1).length >= (run.length - 1) * 0.8 && run.length > 2;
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
// The words without any code in them.
export const noCode = (text) => text.replace(/```[\s\S]*?(?:```|$)|`[^`\n]*`/g, ' ');
