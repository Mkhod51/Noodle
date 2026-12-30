// Turns "lines 12 to 18" into rectangles on the page, so an AI never has to measure anything.
// page(file, n) gives { width, height, lines: [{ text, rect: [left, top, right, bottom] }] }.
// ink(file, n, rect) gives the part of rect with something drawn in it, or null when it is blank.
const PAD = 6;

export async function cropLines({ file, lines, page, ink }) {
  const pages = new Map();
  for (const l of lines) {
    if (!pages.has(l.page)) pages.set(l.page, []);
    pages.get(l.page).push(l.rect);
  }
  const last = Math.max(...pages.keys());
  const out = [];
  for (const [n, rects] of pages) {
    const { width, height, lines: all } = await page(file, n);
    const mine = new Set(rects.map(String));
    const others = all.filter((l) => !mine.has(String(l.rect))).map((l) => l.rect);
    const top = Math.min(...rects.map((r) => r[1]));
    const bottom = Math.max(...rects.map((r) => r[3]));
    // Everything down to the next line of text comes too, because that is where a question's figure is.
    const below = others.filter((r) => r[1] >= bottom - 2).map((r) => r[1]);
    // A question that carries on over the page keeps a figure at the foot of this one, but not the page number.
    const limit = below.length ? Math.min(...below) : n === last ? height * 0.96 : height * 0.94;
    let area = [0, Math.max(0, top - PAD), width, Math.max(bottom + PAD, limit - 2)];
    // Two columns: other text beside it means only its own column.
    const beside = others.some((r) => r[1] < bottom - 3 && r[3] > top + 3);
    if (beside) area = [Math.min(...rects.map((r) => r[0])) - PAD, area[1], Math.max(...rects.map((r) => r[2])) + PAD, bottom + PAD];
    out.push({ file, page: n, rect: await tidy(area, { file, n, ink, width, height, keep: [top, bottom] }) });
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
