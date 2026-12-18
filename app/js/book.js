// Finds the page numbers on a book's contents and index pages. Pure, so it can be tested without a screen.
// A piece of text is { text, node, left, right, top, bottom }. Page numbers are the ones printed in the book.
const LAST = 4000;

// Contents: the whole line leads to the number at the end of it.
export function contentsLinks(pieces, own) {
  const lines = [];
  for (const p of pieces.filter((x) => x.text.trim())) {
    const middle = (p.top + p.bottom) / 2;
    const line = lines.find((l) => middle > l.top && middle < l.bottom);
    if (line) line.pieces.push(p); else lines.push({ top: p.top, bottom: p.bottom, pieces: [p] });
  }
  return lines.flatMap(({ pieces: all }) => {
    all.sort((a, b) => a.left - b.left);
    const last = all.at(-1);
    const m = /(^|\s)(\d{1,4})\s*$/.exec(last.text);
    const wordy = all.some((p) => /[a-z]{2}/i.test(p.text));
    if (!m || !wordy || Number(m[2]) === own || Number(m[2]) > LAST) return [];
    const start = m.index + m[1].length;
    return [{ node: last.node, start, end: start + m[2].length, page: Number(m[2]), left: all[0].left }];
  });
}

// Index: every number after a comma, or at the start of a line that carries on from the one before.
export function indexLinks(pieces, own) {
  return pieces.flatMap((p) => [...p.text.matchAll(/(^\s*|,\s*)(\d{1,4})(?=\s*(?:,|[–-]\s*\d|$))/g)]
    .map((m) => ({ node: p.node, start: m.index + m[1].length, end: m.index + m[0].length, page: Number(m[2]) }))
    .filter((hit) => hit.page > 0 && hit.page !== own));
}

export function bookOf(mod, file) {
  for (const folder of mod.files) {
    const hit = folder.files.find((f) => f.file === file);
    if (hit) return hit.contents || hit.index ? { offset: 0, ...hit } : null;
  }
  return null;
}

const within = (range, page) => !!range && page >= range[0] && page <= range[1];

// go(page) gets a PDF page, counted from the start of the file.
export const linksFor = (book, go) => (page, total) => {
  const find = within(book.contents, page) ? contentsLinks : within(book.index, page) ? indexLinks : null;
  if (!find) return null;
  return {
    find: (pieces) => find(pieces, page - book.offset).filter((hit) => hit.page + book.offset <= total),
    go: (printed) => go(printed + book.offset),
  };
};
