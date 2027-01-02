import { gutter } from '../scans.js';
import { codeOf, codeOn, markSpread, pitches } from './code.js';
import { joinFormulas } from './formulas.js';

const round = (n) => Math.round(n * 10) / 10;

// A page printed from a web browser gives its formulas after all of its words, which leaves a gap in the line for each.
// This puts them back where they belong, or returns null when a page isn't like that.
function refilled(items, place) {
  const scraps = items.filter((i) => i.str?.trim()).map((item) => {
    const size = Math.hypot(item.transform[2], item.transform[3]) || item.height || 10;
    const [left, base] = place(item.transform[4], item.transform[5]);
    return { item, size, left, base, right: place(item.transform[4] + item.width, item.transform[5])[0] };
  });
  for (let k = 5; k < scraps.length - 2; k += 1) {
    if (scraps[k].base > scraps[k - 1].base - scraps[k].size * 3) continue;
    const rows = [];
    for (const s of scraps.slice(0, k)) {
      const row = rows.at(-1);
      if (row && Math.abs(row.base - s.base) < 2) row.own.push(s);
      else rows.push({ base: s.base, size: s.size, own: [s], more: [] });
    }
    for (const r of rows) { r.own.sort((a, b) => a.left - b.left); r.end = Math.max(...r.own.map((s) => s.right)); }
    const late = scraps.slice(k);
    const loose = [];
    for (const s of late) {
      const near = s.size * 0.4;
      const row = rows.find((r) => Math.abs(r.base - s.base) < r.size * 0.9 && ((s.left > r.end - near && s.left < r.end + near)
        || (s.left < r.own[0].left && Math.abs(r.base - s.base) < r.size * 0.5) || r.own.some((o, i) => i && o.left - r.own[i - 1].right > r.size * 0.3 && s.left > r.own[i - 1].right - near && s.right < o.left + near)));
      if (row) { row.more.push(s); row.end = Math.max(row.end, s.right); } else loose.push(s);
    }
    if (late.length - loose.length < Math.max(3, late.length * 0.4) || rows.filter((r) => r.more.length).length < 2) continue;
    // What is over a fraction's line is read before what is under it.
    const inRow = (r) => {
      const groups = [];
      for (const s of [...r.own, ...r.more].sort((a, b) => a.left - b.left)) {
        const last = groups.at(-1);
        if (last && s.left < last.right - 1) { last.list.push(s); last.right = Math.max(last.right, s.right); } else groups.push({ right: s.right, list: [s] });
      }
      return groups.flatMap((g) => g.list.sort((a, b) => (Math.abs(a.base - b.base) > r.size * 0.5 ? a.base - b.base : a.left - b.left)));
    };
    const level = [];
    for (const s of loose.sort((a, b) => a.base - b.base)) {
      if (level.length && s.base - level.at(-1).base < 4) level.at(-1).list.push(s);
      else level.push({ base: s.base, list: [s] });
    }
    return [...rows.map((r) => ({ base: r.base, list: inRow(r), size: r.size })), ...level.map((l) => ({ ...l, list: l.list.sort((a, b) => a.left - b.left) }))].sort((a, b) => a.base - b.base);
  }
  return null;
}

// A line's words with what is raised or lowered marked as in LaTeX, "5^{3}" and "a_{n}", or '' when nothing is. Without this
// 5 to the 3 is read as 53. `bits` are { text, size, base, at, to } in the order they are read.
const SMALL = /[\p{L}\d+\-−*=∗′'∞|/<>≤≥→]/u;
function marked(bits) {
  const size = Math.max(...bits.map((b) => b.size));
  const big = bits.filter((b) => b.size > size * 0.9 && b.text.trim());
  const groups = [];
  let gap = false;
  for (const b of bits) {
    if (!b.text.trim()) { gap = true; continue; }
    // Next to the nearest full-sized letters, because a line can drift. Small words, as in a label, are not an index.
    const near = big.reduce((a, c) => (Math.abs(c.at - b.at) < Math.abs(a.at - b.at) ? c : a), big[0]);
    const off = b.size < size * 0.86 && SMALL.test(b.text) && !/[a-z]{4}/i.test(b.text) ? (near.base - b.base) / size : 0;
    const kind = off > 0.12 ? '^' : off < -0.05 ? '_' : '';
    const text = `${gap && !/^\s/.test(b.text) ? ' ' : ''}${b.maths ? `${/^\s/.test(b.text) ? ' ' : ''}${b.maths}` : b.text}`;
    gap = false;
    const last = groups.at(-1);
    if (last?.kind === kind) { last.text += text; last.to = b.to; } else groups.push({ kind, text, at: b.at, to: b.to });
  }
  let out = '';
  for (let k = 0; k < groups.length; k += 1) {
    const [g, next] = [groups[k], groups[k + 1]];
    const inside = (x) => x.text.trim().replace(/[{}]/g, '\\$&');
    const space = /^\s/.test(g.text) ? ' ' : '';
    // One right over the other, with nothing before them to be a power or an index of.
    if (g.kind === '^' && next?.kind === '_' && next.at < g.to - size * 0.1 && (space || !/[\p{L}\d)\]}|′]$/u.test(out))) { out += `${space}\\frac{${inside(g)}}{${inside(next)}}`; k += 1; } else out += g.kind ? `${space}${g.kind}{${inside(g)}}` : g.text;
  }
  out = out.replace(/\s+/g, ' ').trim();
  return groups.some((g) => g.kind) || bits.some((b) => b.maths) ? out : '';
}

function asLine({ list, size }) {
  let end = null;
  const bits = [];
  const text = list.map((s) => {
    const space = end !== null && (s.left - end > s.size * 0.18 || s.left < end - s.size * 0.3) ? ' ' : '';
    end = s.right;
    bits.push({ text: space + s.item.str, size: s.size, base: s.base, at: s.left, to: s.right, mono: s.item.mono, str: s.item.str, maths: s.item.maths });
    return space + s.item.str;
  }).join('').replace(/\s+/g, ' ').trim();
  const maths = marked(bits);
  const bold = list.filter((s) => s.item.bold).reduce((n, s) => n + s.item.str.length, 0) > text.length / 2;
  const box = [Math.min(...list.map((s) => s.left)), Math.min(...list.map((s) => s.base - s.size)), Math.max(...list.map((s) => s.right)), Math.max(...list.map((s) => s.base + s.size * 0.3))];
  return { text, rect: box.map(round), size: round(size ?? Math.max(...list.map((s) => s.size))), ...(bold && { bold: true }), ...(maths && { maths }), bits };
}
// Program code is kept as it is laid out, and has no powers in it.
function coded(lines) {
  const looks = pitches(lines.flatMap((l) => l.bits));
  markSpread(lines, looks);
  const code = codeOn(lines.map((l) => (looks.size && l.bits.some((b) => b.mono) || (looks.size && /^\d+$/.test(l.text)) ? codeOf(l.bits, looks) : null)), lines.map((l) => l.size));
  return lines.map(({ bits, maths, ...l }, k) => ({ ...l, ...(code[k] !== null ? { code: code[k] } : maths && { maths }) }));
}

// Word and web pages write a formula's letters with the special italic ones in Unicode, which a search for "x" never finds and the
// free model copies badly. Double-struck and script letters stay, because they mean something of their own.
const SLANTED = /[\u{1d400}-\u{1d49b}\u{1d5a0}-\u{1d7ff}ℎ]/gu;
const inPlainLetters = (item) => (item.str && item.str.search(SLANTED) >= 0 ? { ...item, str: item.str.replace(SLANTED, (c) => c.normalize('NFKC')) } : item);

// A PDF gives its text in scraps. This joins them into lines, each with where it is on the page, and `maths` when it has
// powers or indexes.
// `place` turns a point in the PDF into one measured from the page's top left corner.
export function toLines(given, place) {
  const items = joinFormulas(given.map(inPlainLetters), marked);
  const rows = refilled(items, place);
  if (rows) return coded(rows.map(asLine));
  const lines = [];
  let line = null;
  for (const item of items) {
    if (!item.str) { if (item.hasEOL) line = null; continue; }
    const [, , c, d, x, y] = item.transform;
    const size = Math.hypot(c, d) || item.height || 10;
    const [left, base] = place(x, y);
    const [right] = place(x + item.width, y);
    // A power or an index sits a little off the line and still belongs to it. So does text further along the same line.
    const joins = line && Math.abs(base - line.base) < Math.max(size, line.size) * 0.55 && left > line.right - Math.max(size, line.size) * 1.5 && left - line.right < size * 12;
    let space = '';
    if (!joins) {
      if (!item.str.trim()) continue;
      line = { text: '', base, size, left, right, top: base - size, bottom: base + size * 0.3, thick: 0, bits: [] };
      lines.push(line);
    } else if (item.str.trim() && left - line.right > size * 0.18 && !/\s$/.test(line.text) && !/^\s/.test(item.str)) space = ' ';
    line.text += space + item.str;
    line.bits.push({ text: space + item.str, size, base, at: left, to: right, mono: item.mono, str: item.str, maths: item.maths });
    if (item.bold) line.thick += item.str.length;
    if (item.str.trim()) {
      line.right = Math.max(line.right, right);
      // A matrix is as tall as its brackets.
      const [top, bottom] = item.tall?.map((v) => place(x, v)[1]) ?? [base - size, base + size * 0.3];
      line.top = Math.min(line.top, top);
      line.bottom = Math.max(line.bottom, bottom);
      if (size > line.size) { line.size = size; line.base = base; }
    }
  }
  return coded(lines.filter((l) => l.text.trim()).map((l) => ({ ...l, maths: marked(l.bits) })).map((l) => ({ text: l.text.replace(/\s+/g, ' ').trim(), rect: [l.left, l.top, l.right, l.bottom].map(round), size: round(l.size), ...(l.thick > l.text.length / 2 && { bold: true }), ...(l.maths && { maths: l.maths }), bits: l.bits })));
}

// The lines that start with a number, at the edge the first of them is at.
function numbered(lines) {
  const list = lines.flatMap((l) => { const n = /^\W{0,2}(?:Q|Question |Exercise |Problem )?(\d+)\s*[.):]?(?=\s|$|\()/i.exec(l.text)?.[1]; return n ? [{ n: Number(n), top: l.rect[1], x: l.rect[0] }] : []; });
  return list.filter((l) => Math.abs(l.x - list[0].x) < 9);
}

// The lines of a normal page in the order a person reads them: when it has two columns, the left one comes first, and the
// lines in the right one have `side`, where it starts, as they do on a scan.
export function inColumns(lines, width, height) {
  const split = width < height ? gutter(lines.map(({ rect: [left, top, right, bottom] }) => ({ left, top, right, bottom })), width) : null;
  if (!split) return lines;
  const right = lines.filter((l) => l.rect[0] >= split - 2).map((l) => ({ ...l, side: round(split) }));
  const left = lines.filter((l) => l.rect[0] < split - 2);
  // Questions in a grid, 1 and 2 side by side with 3 and 4 under them, are read across.
  const [odd, even] = [numbered(left), numbered(right)];
  if (even.length < 2 || odd.length - even.length > 1 || !even.every((e, i) => odd[i]?.n === e.n - 1 && e.n === even[0].n + 2 * i && Math.abs(odd[i].top - e.top) < 12)) return [...left, ...right];
  const band = (l) => odd.findLastIndex((o) => l.rect[1] > o.top - 6);
  return [-1, ...odd.keys()].flatMap((k) => [...left, ...right].filter((l) => band(l) === k));
}

// The box round everything that isn't the background, from a canvas's pixels.
export function inkBox({ data, width, height }) {
  const back = [data[0], data[1], data[2]];
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      if (Math.abs(data[i] - back[0]) + Math.abs(data[i + 1] - back[1]) + Math.abs(data[i + 2] - back[2]) < 60) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  return right < 0 ? null : [left, top, right + 1, bottom + 1];
}

// The same for a scan, where the paper is never one colour: ink is what is much darker than the paper around it, and a
// speck on its own is not ink.
const TILE = 24;
export function inkOnPaper({ data, width, height }) {
  const light = (x, y) => { const i = (y * width + x) * 4; return data[i] * 0.3 + data[i + 1] * 0.6 + data[i + 2] * 0.1; };
  const rows = new Array(height).fill(0);
  const columns = new Array(width).fill(0);
  for (let top = 0; top < height; top += TILE) {
    for (let left = 0; left < width; left += TILE) {
      const tile = [];
      for (let y = top; y < Math.min(height, top + TILE); y += 1) for (let x = left; x < Math.min(width, left + TILE); x += 1) tile.push([light(x, y), x, y]);
      const paper = tile.map((t) => t[0]).sort((a, b) => a - b)[Math.floor(tile.length * 0.75)];
      for (const [l, x, y] of tile) if (l < paper * 0.75) { rows[y] += 1; columns[x] += 1; }
    }
  }
  const inked = (list) => list.map((n, i) => [n, i]).filter(([n]) => n > 1).map(([, i]) => i);
  const [down, across] = [inked(rows), inked(columns)];
  return down.length && across.length ? [across[0], down[0], across.at(-1) + 1, down.at(-1) + 1] : null;
}
