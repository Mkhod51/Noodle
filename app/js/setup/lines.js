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
