import { gutter } from '../scans.js';

// A PDF gives its text in scraps. This joins them into lines, each with where it is on the page.
// `place` turns a point in the PDF into one measured from the page's top left corner.
export function toLines(items, place) {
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
    if (!joins) {
      if (!item.str.trim()) continue;
      line = { text: '', base, size, left, right, top: base - size, bottom: base + size * 0.3, thick: 0 };
      lines.push(line);
    } else if (item.str.trim() && left - line.right > size * 0.18 && !/\s$/.test(line.text) && !/^\s/.test(item.str)) line.text += ' ';
    line.text += item.str;
    if (item.bold) line.thick += item.str.length;
    if (item.str.trim()) {
      line.right = Math.max(line.right, right);
      line.top = Math.min(line.top, base - size);
      line.bottom = Math.max(line.bottom, base + size * 0.3);
      if (size > line.size) { line.size = size; line.base = base; }
    }
  }
  const round = (n) => Math.round(n * 10) / 10;
  return lines.filter((l) => l.text.trim()).map((l) => ({ text: l.text.replace(/\s+/g, ' ').trim(), rect: [l.left, l.top, l.right, l.bottom].map(round), size: round(l.size), ...(l.thick > l.text.length / 2 && { bold: true }) }));
}

// The lines of a normal page in the order a person reads them: when it has two columns, the left one comes first, and the
// lines in the right one have `side`, where it starts, as they do on a scan.
export function inColumns(lines, width, height) {
  const split = width < height ? gutter(lines.map(({ rect: [left, top, right, bottom] }) => ({ left, top, right, bottom })), width) : null;
  if (!split) return lines;
  const right = lines.filter((l) => l.rect[0] >= split - 2);
  return [...lines.filter((l) => !right.includes(l)), ...right.map((l) => ({ ...l, side: Math.round(split * 10) / 10 }))];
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
