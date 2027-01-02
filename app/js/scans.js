// Turns a scanned page into the same lines of text a normal PDF page gives, so everything that reads pages can read it.
// Two readers look at each page. Apple's knows exactly where every line is but can't read formulas. The free model can,
// and writes the page out as Markdown, but doesn't know where anything is. So the places come from the first and, once the
// two have been lined up, the words from the second. Where they disagree too much, the first is the one believed.

const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor((list.length - 1) / 2)] ?? 0;
const round = (n) => Math.round(n * 10) / 10;

// Where a page divides into two columns or an open book's two pages, in points, or null.
export function gutter(lines, width) {
  let best = null;
  for (let x = width * 0.38; x <= width * 0.62; x += width * 0.01) {
    const over = lines.filter((l) => l.left < x - 2 && l.right > x + 2).length;
    const [left, right] = [lines.filter((l) => l.right <= x + 2).length, lines.filter((l) => l.left >= x - 2).length];
    if (left < 5 || right < 5 || over > lines.length * 0.12) continue;
    const off = Math.abs(x - width / 2);
    if (!best || over < best.over || (over === best.over && off < best.off)) best = { x, over, off };
  }
  if (!best) return null;
  // A table has short scraps on both sides. A column is filled most of the way across.
  const wide = (list, room) => list.filter((l) => l.right - l.left > room * 0.55).length >= Math.max(3, list.length * 0.1);
  return wide(lines.filter((l) => l.right <= best.x + 2), best.x - Math.min(...lines.map((l) => l.left)))
    && wide(lines.filter((l) => l.left >= best.x - 2), Math.max(...lines.map((l) => l.right)) - best.x) ? best.x : null;
}

// What Apple's reader found as { lines, split } in points, in the order a person reads them. Scraps side by side become one line.
// A line in a right-hand column has `side`, where that column starts.
// `found` has { text, at: [left, top, right, bottom], tall, drop } as parts of the page.
export function layOut(found, width, height) {
  const long = found.filter((f) => f.at[2] - f.at[0] > 0.2);
  const lean = middle(long.map((f) => ((f.drop || 0) * height) / ((f.at[2] - f.at[0]) * width)));
  const all = found.filter((f) => f.text.trim()).map((f) => {
    const [left, top, right, bottom] = [f.at[0] * width, f.at[1] * height, f.at[2] * width, f.at[3] * height];
    // Level, as if the page had been straight.
    return { text: f.text.replace(/\s+/g, ' ').trim(), left, top, right, bottom, tall: f.tall * height, level: (top + bottom) / 2 - (lean * (left + right)) / 2 };
  });
  const split = gutter(all, width);
  const usual = middle(all.map((l) => l.tall)) || 10;
  const column = (list) => {
    const rows = [];
    for (const l of [...list].sort((a, b) => a.level - b.level)) {
      const row = rows.at(-1);
      // The scraps of a big formula are above and below each other, so only what is clearly level is joined.
      if (row && Math.abs(row.level - l.level) < usual * 0.4 && row.parts.every((p) => p.right <= l.left + 2 || p.left >= l.right - 2)) row.parts.push(l);
      else rows.push({ level: l.level, parts: [l] });
    }
    return rows.map(({ parts }) => {
      parts.sort((a, b) => a.left - b.left);
      return { text: parts.map((p) => p.text).join('  '), rect: [Math.min(...parts.map((p) => p.left)), Math.min(...parts.map((p) => p.top)), Math.max(...parts.map((p) => p.right)), Math.max(...parts.map((p) => p.bottom))].map(round), tall: Math.max(...parts.map((p) => p.tall)) };
    });
  };
  let rows;
  if (split) {
    const [left, right] = [all.filter((l) => (l.left + l.right) / 2 <= split), all.filter((l) => (l.left + l.right) / 2 > split)];
    rows = [...column(left), ...column(right).map((l) => ({ ...l, side: round(split) }))];
  } else rows = column(all);
  // Letters with tails look taller, so only what is much taller than the rest counts as a heading.
  return { split: split && round(split), lines: rows.map(({ tall, ...l }) => ({ ...l, text: l.text.replace(/\s{2,}/g, '  '), size: tall > usual * 1.55 && /[A-Za-z]{3}/.test(l.text) && l.text.length < 90 ? 15 : 10 })) };
}

// ---------- Lining the two up ----------

const plain = (w) => w.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');

// The pieces of a page of Markdown: words, and formulas kept whole. `row` is the line of Markdown each came from.
export function pieces(markdown) {
  const out = [];
  let table = false;
  markdown.replace(/\r/g, '').replace(/\$\$\s*([\s\S]*?)\s*\$\$/g, (_, m) => `$${m.replace(/\s*\n\s*/g, ' ')}$`).split('\n').forEach((line, row) => {
    if (/^\s*\|?[\s:|-]*-{2,}[\s:|-]*$/.test(line)) return;
    const head = /^(#{1,6})\s/.exec(line)?.[1].length || 0;
    table = /^\s*\|/.test(line);
    const text = line.replace(/^#{1,6}\s+/, '').replace(table ? /\|/g : /^$/, '  ');
    // Dollars that hold a formula, or anything else up to a space.
    for (const [w] of text.matchAll(/\$(?:\\.|[^$\\])+\$[^\s$]*|[^\s$]+(?:\$(?:\\.|[^$\\])+\$[^\s$]*)?|\$/g)) out.push({ w, row, head, key: w.includes('$') ? '' : plain(w) });
  });
  return out;
}

const near = (a, b) => {
  if (a === b) return 2;
  if (Math.min(a.length, b.length) < 4 || Math.abs(a.length - b.length) > 1) return 0;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i += 1;
  const rest = (s, n) => s.slice(i + n);
  return rest(a, 1) === rest(b, 1) || rest(a, 1) === rest(b, 0) || rest(a, 0) === rest(b, 1) ? 1.5 : 0;
};

// Which word goes with which, keeping both in order: for each of `a`, its place in `b`, or -1.
function pair(a, b) {
  const wide = b.length + 1;
  const score = new Float32Array((a.length + 1) * wide);
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      const same = a[i] && b[j] ? near(a[i], b[j]) : 0;
      score[i * wide + j] = Math.max(score[(i + 1) * wide + j], score[i * wide + j + 1], same ? same + score[(i + 1) * wide + j + 1] : 0);
    }
  }
  const out = Array(a.length).fill(-1);
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    const same = a[i] && b[j] ? near(a[i], b[j]) : 0;
    if (same && score[i * wide + j] === Math.fround(same + score[(i + 1) * wide + j + 1])) { out[i] = j; i += 1; j += 1; }
    else if (score[(i + 1) * wide + j] >= score[i * wide + j + 1]) i += 1; else j += 1;
  }
  return out;
}

// The lines again with the Markdown's words in them, as { lines, agreed }. `agreed` is how far the two readers said the same,
// from 0 to 1. Below ENOUGH the lines are left as they were.
export const ENOUGH = 0.8;
export function lineUp(lines, markdown) {
  const ours = lines.flatMap((l, at) => l.text.split(/\s+/).filter(Boolean).map((w) => ({ at, key: plain(w) })));
  const theirs = pieces(markdown);
  const mates = pair(theirs.map((t) => t.key), ours.map((o) => o.key));
  const words = (list) => list.filter((x) => /^[a-z]{3,}$/.test(x.key));
  const met = new Set(mates.filter((m) => m >= 0));
  const hit = words(theirs).filter((t) => mates[theirs.indexOf(t)] >= 0).length;
  const total = Math.max(words(ours).length, words(theirs).length);
  const agreed = total ? Math.min(hit, words(ours).filter((o) => met.has(ours.indexOf(o))).length) / total : 0;
  if (agreed < ENOUGH) return { lines, agreed };

  // A formula has no word to go by, so it goes between the words around it, where the first reader has a scrap left over.
  const at = mates.map((m) => (m < 0 ? null : ours[m].at));
  const spare = new Set(ours.flatMap((o, k) => (met.has(k) ? [] : [o.at])));
  const last = lines.length - 1;
  for (let k = 0; k < theirs.length;) {
    if (at[k] !== null) { k += 1; continue; }
    let to = k;
    while (to < theirs.length && at[to] === null) to += 1;
    const [before, after] = [k ? at[k - 1] : null, to < theirs.length ? at[to] : null];
    const [from, until] = [before ?? 0, after ?? last];
    // Lines with nothing matched on them are formulas of their own.
    const own = [];
    for (let n = from; n <= until; n += 1) if (spare.has(n) && !at.includes(n)) own.push(n);
    for (let i = k; i < to; i += 1) {
      const joined = before !== null && theirs[i].row === theirs[k - 1].row;
      const leads = after !== null && theirs[i].row === theirs[to].row;
      if (from === until) at[i] = from;
      else if (joined && !(leads && !spare.has(before) && spare.has(after))) at[i] = before;
      else if (leads && !own.length) at[i] = after;
      else at[i] = own[0] ?? (leads ? after : before ?? after ?? 0);
    }
    k = to;
  }
  for (let k = 1; k < at.length; k += 1) at[k] = Math.max(at[k], at[k - 1]);
  const heads = new Map();
  const text = lines.map(() => []);
  theirs.forEach((t, k) => { text[at[k]].push(t.w); if (t.head) heads.set(at[k], t.head); });
  return {
    agreed,
    lines: lines.map((l, n) => {
      const said = text[n].join(' ').replace(/\*\*|__/g, '').replace(/(^|\s)\*(?=\S)([^*$]*)\*(?!\w)/g, '$1$2').trim();
      // What only the first reader saw is kept when it has words in it. Scraps of a formula are not.
      const mine = said || (/[A-Za-z]{3,}|^\W*\d+\W*$/.test(l.text) ? l.text : '');
      return { ...l, text: mine || '·', size: heads.has(n) ? { 1: 18, 2: 13.5 }[heads.get(n)] || 12 : 10 };
    }),
  };
}

// A whole file's reading as Markdown, for people and for an AI to read.
export const asMarkdown = (name, pages) => `# ${name}\n\n${Object.keys(pages).map(Number).sort((a, b) => a - b).map((n) => `<!-- page ${n} -->\n\n${pages[n].markdown || pages[n].lines.map((l) => l.text).join('\n')}`).join('\n\n')}\n`;
