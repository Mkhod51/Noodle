// Turns "lines 12 to 18" into rectangles on the page, so an AI never has to measure anything.
// page(file, n) gives { width, height, lines: [{ text, rect: [left, top, right, bottom] }] }.
// ink(file, n, rect) gives the part of rect with something drawn in it, or null when it is blank.
const PAD = 6;

export async function cropLines({ file, lines, page, ink }) {
  // The two columns of a scanned page, or the two pages of an open book, are cut apart.
  const pages = new Map();
  for (const l of lines) {
    const key = `${l.page} ${l.side || 0}`;
    if (!pages.has(key)) pages.set(key, { n: l.page, side: l.side || 0, rects: [] });
    pages.get(key).rects.push(l.rect);
  }
  const last = [...pages.values()].sort((a, b) => a.n - b.n || a.side - b.side).at(-1);
  const out = [];
  for (const now of pages.values()) {
    const { n, side, rects } = now;
    const { width: whole, height, lines: every, scan } = await page(file, n);
    const all = every.filter((l) => (l.side || 0) === side);
    const width = side ? whole : every.find((l) => l.side)?.side || whole;
    const mine = new Set(rects.map(String));
    const others = all.filter((l) => !mine.has(String(l.rect))).map((l) => l.rect);
    const top = Math.min(...rects.map((r) => r[1]));
    const bottom = Math.max(...rects.map((r) => r[3]));
    // Everything down to the next line of text comes too, because that is where a question's figure is.
    const below = others.filter((r) => r[1] >= bottom - 2).map((r) => r[1]);
    // A question that carries on over the page keeps a figure at the foot of this one, but not the page number.
    const limit = below.length ? Math.min(...below) : now === last ? height * 0.96 : height * 0.94;
    let area = [side, Math.max(0, top - PAD), width, Math.max(bottom + PAD, limit - 2)];
    // Two columns: other text beside it means only its own column.
    const beside = others.some((r) => r[1] < bottom - 3 && r[3] > top + 3);
    if (beside) area = [Math.min(...rects.map((r) => r[0])) - PAD, area[1], Math.max(...rects.map((r) => r[2])) + PAD, bottom + PAD];
    const rect = await tidy(area, { file, n, ink, width, height, keep: [top, bottom] });
    // A scan is never quite straight, so its lines lean into each other. The cut goes halfway between them.
    if (scan && !beside) {
      const above = others.filter((r) => r[1] < top).map((r) => r[3]);
      if (above.length) rect[1] = Math.max(rect[1], Math.round((Math.max(...above) + top) * 5) / 10);
      const next = others.filter((r) => r[3] > bottom).map((r) => r[1]);
      if (next.length) rect[3] = Math.min(rect[3], Math.round((Math.min(...next) + bottom) * 5) / 10);
    }
    out.push({ file, page: n, rect });
  }
  return out;
}

// A part of a page given in percent from the top, for pages that are only a picture.
export async function cropArea({ file, area, page, ink }) {
  const { width, height } = await page(file, area.page);
  const rect = [0, (height * area.from) / 100, width, (height * area.to) / 100];
  return { file, page: area.page, rect: await tidy(rect, { file, n: area.page, ink, width, height }) };
}

async function tidy(area, { file, n, ink, width, height, keep }) {
  const drawn = (await ink?.(file, n, area)) || area;
  const rect = [drawn[0] - PAD, drawn[1] - PAD, drawn[2] + PAD, drawn[3] + PAD];
  if (keep) { rect[1] = Math.min(rect[1], keep[0] - 2); rect[3] = Math.max(rect[3], keep[1] + 2); }
  return [Math.max(0, rect[0]), Math.max(0, rect[1]), Math.min(width, rect[2]), Math.min(height, rect[3])].map((v) => Math.round(v * 10) / 10);
}
