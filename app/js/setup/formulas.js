// Puts formulas back together. A PDF gives a matrix as brackets a bit at a time with rows of numbers between them, a sum's limits
// as small letters above and below it, and a fraction as two lines. Each becomes one scrap, with `str` to read and `maths` in LaTeX.
// It all goes by where things are on the page, and anything that isn't clearly one of these is left as it was.

// Tall brackets are made of a top, as many middles as it takes, and a bottom. TeX's fonts hang each from its own origin, and
// the letters in Unicode stand on theirs.
const PIECES = [
  ['(', 'pmatrix', '\uf8eb\uf8ec\uf8ed', '⎛⎜⎝'], ['[', 'bmatrix', '\uf8ee\uf8ef\uf8f0', '⎡⎢⎣'], ['{', 'cases', '\uf8f1\uf8f2\uf8f4\uf8f3', '⎧⎨⎪⎩'],
  [')', 'pmatrix', '\uf8f6\uf8f7\uf8f8', '⎞⎟⎠'], [']', 'bmatrix', '\uf8f9\uf8fa\uf8fb', '⎤⎥⎦'], ['|', 'vmatrix', '∣', '⎢|'],
];
const PARTNER = { '(': ')', '[': ']', '|': '|' };
const KIND = { '(': 'pmatrix', '[': 'bmatrix', '{': 'cases', '|': 'vmatrix' };

const sized = (i) => Math.hypot(i.transform[2], i.transform[3]) || i.height || 10;

// Every bracket that is taller than a line, as { sign, left, right, top, bottom, own }, where `own` are its scraps.
function brackets(scraps) {
  const out = [];
  for (const s of scraps) {
    const text = s.str.trim();
    // One that is a single sign, from a font that says how far down it goes.
    if (s.item.reach && /^[()[\]{}]$/.test(text)) { out.push({ sign: text, left: s.left, right: s.right, top: s.item.top, bottom: s.item.top - s.item.reach * s.size, own: [s] }); continue; }
    const kind = [...text].length === 1 && PIECES.find(([, , tex, letters]) => tex.includes(text) || letters.includes(text));
    if (!kind) continue;
    const [sign, , tex] = kind;
    const hangs = tex.includes(text);
    const last = out.findLast((b) => b.sign === sign && b.hangs === hangs && Math.abs(b.left - s.left) < 1.5);
    const [top, bottom] = hangs ? [s.y, s.y - (sign === '|' ? 0.6 : 1.76) * s.size] : [s.y + s.size, s.y - 0.2 * s.size];
    // The top of another one under it starts again.
    const starts = text === tex[0] || text === kind[3][0];
    if (last && (sign === '|' ? top > last.bottom - s.size : !starts)) { last.own.push(s); last.bottom = Math.min(last.bottom, bottom); } else out.push({ sign, hangs, left: s.left, right: s.right, top, bottom, own: [s] });
  }
  return out.filter((b) => b.own.length > 1 || b.own[0].item.reach);
}

// Three full stops one under another, or going down a slope, are one sign.
function dotted(scraps) {
  const out = [];
  for (const s of scraps) {
    const last = out.at(-1);
    if (s.str.trim() === '.' && last?.dots && last.dots.length < 3) {
      const d = last.dots.at(-1);
      const [down, along] = [d.y - s.y, s.left - d.left];
      if (down > s.size * 0.15 && down < s.size * 0.6 && along > -1 && along < s.size * 0.7) { last.dots.push(s); continue; }
    }
    out.push(s.str.trim() === '.' ? { dots: [s] } : s);
  }
  return out.flatMap((s) => (s.dots?.length === 3 ? [{ ...s.dots[1], left: s.dots[0].left, right: s.dots[2].right, str: s.dots[2].left - s.dots[0].left < 1 ? '⋮' : '⋱' }] : s.dots ?? [s]));
}

const SAID = [[/\. ?\. ?\./g, '\\ldots '], [/· ?· ?·|⋯/g, '\\cdots '], [/⋮/g, '\\vdots '], [/⋱/g, '\\ddots ']];
const inTex = (text) => SAID.reduce((t, [sign, tex]) => t.replace(sign, tex), text).trim();

// The rows of cells among some scraps, or null when they don't make a grid. `say` gives a cell's words as LaTeX.
function grid(inside, say) {
  const size = Math.max(...inside.map((s) => s.size));
  const rows = [];
  for (const s of dotted(inside).filter((x) => x.size > size * 0.9).sort((a, b) => b.y - a.y)) {
    const row = rows.at(-1);
    if (row && row.y - s.y < size * 0.5) row.list.push(s); else rows.push({ y: s.y, list: [s] });
  }
  if (rows.length < 2 || rows.some((r, i) => i && (rows[i - 1].y - r.y < size * 0.85 || rows[i - 1].y - r.y > size * 3))) return null;
  for (const s of inside.filter((x) => x.size <= size * 0.9)) {
    const row = rows.reduce((a, r) => (Math.abs(r.y - s.y) < Math.abs(a.y - s.y) ? r : a));
    if (Math.abs(row.y - s.y) > size * 0.6) return null;
    row.list.push(s);
  }
  for (const row of rows) {
    row.cells = [];
    for (const s of row.list.sort((a, b) => a.left - b.left)) {
      const cell = row.cells.at(-1);
      if (cell && s.left - cell.right < size * 0.55) { cell.list.push(s); cell.right = Math.max(cell.right, s.right); } else row.cells.push({ left: s.left, right: s.right, list: [s] });
    }
  }
  // Cells that are over or under each other are in one column, however each is lined up.
  const columns = [];
  for (const c of rows.flatMap((r) => r.cells).sort((a, b) => a.left - b.left)) {
    const last = columns.at(-1);
    if (last && c.left < last.right) last.right = Math.max(last.right, c.right); else columns.push({ left: c.left, right: c.right });
  }
  const table = rows.map((r) => columns.map((k) => r.cells.filter((c) => c.left >= k.left - 0.01 && c.right <= k.right + 0.01)));
  if (table.some((r) => r.some((c) => c.length > 1))) return null;
  return {
    rows,
    text: table.map((r) => r.map(([c]) => (c ? read(c.list) : '')).join(' ').trim()).join('; '),
    maths: table.map((r) => r.map(([c]) => (c ? tex(c.list, say) : ''))),
  };
}

const NAMES = /^(?:sin|cos|tan|log|ln|exp|max|min|lim|det|arg|deg|dim|ker|gcd|mod|sup|inf)$/;
// The words in "x^2 if x > 0" are words, not letters multiplied together.
const withWords = (tex) => tex.replace(/(?<![\\A-Za-z{])([A-Za-z]{2,}(?: [A-Za-z]{2,})*)(?![A-Za-z}])(\s?)/g, (_, w, gap) => (NAMES.test(w) ? `\\${w} ` : `\\text{${w}${gap}}`)).replace(/\s+/g, ' ');

// Browsers and Word draw a bracket two rows tall as an ordinary one, often in one scrap with what is beside it.
function split(items) {
  return items.flatMap((item) => {
    const m = /^(.*?\S.*?)([([])\s*$/.exec(item.str || '') ?? /^()([)\]])(\s*\S.*)$/.exec(item.str || '');
    if (!m) return [item];
    const [before, sign, after = ''] = m.slice(1);
    const each = item.width / [...item.str].length;
    const at = (from, str) => ({ ...item, str, width: each * [...str].length, transform: [...item.transform.slice(0, 4), item.transform[4] + each * from, item.transform[5]] });
    return [before && at(0, before), at([...before].length, sign), after && at(1, after)].filter(Boolean);
  });
}

const scrapsOf = (items) => items.flatMap((item, k) => (item.str?.trim() && !item.transform[1] ? [{ item, k, str: item.str, left: item.transform[4], right: item.transform[4] + item.width, y: item.transform[5], size: sized(item) }] : []));

// Puts one scrap in the place of several: each of `made` is { own, item }. The blanks among them go too, and so do the line ends
// next to them, because what is there is now all on one line.
function swapped(items, made) {
  if (!made.length) return items;
  const gone = new Set(made.flatMap((m) => m.own.map((s) => s.k)));
  const put = new Map(made.map((m) => [Math.min(...m.own.map((s) => s.k)), m.item]));
  const within = (i) => made.some(({ item: m }) => i.transform[4] >= m.transform[4] - 1 && i.transform[4] < m.transform[4] + m.width + 1 && i.transform[5] < m.tall[0] && i.transform[5] > m.tall[1]);
  const out = items.flatMap((item, k) => (put.has(k) ? [put.get(k)] : gone.has(k) || (!item.str?.trim() && within(item)) ? [] : [item]));
  const fresh = new Set(put.values());
  const beside = (k, step) => { let n = k + step; while (out[n] && !out[n].str) n += step; return fresh.has(out[n]); };
  return out.filter((item, k) => item.str || !(beside(k, 1) || beside(k, -1)));
}
const madeOf = (own, { str, maths, left, right, y, size, top, bottom }) => ({ own, item: { ...own[0].item, reach: undefined, str, maths, transform: [size, 0, 0, size, left, y], width: right - left, height: size, tall: [top, bottom] } });
const highest = (list) => Math.max(...list.map((s) => s.item.tall?.[0] ?? s.y + s.size * 0.8));
const lowest = (list) => Math.min(...list.map((s) => s.item.tall?.[1] ?? s.y - s.size * 0.25));
// Some scraps side by side as one piece of maths.
const spaced = (list) => [...list].sort((a, b) => a.left - b.left).map((s, i, all) => ({ text: (i && s.left - all[i - 1].right > s.size * 0.15 ? ' ' : '') + s.str, maths: s.item.maths, size: s.size, base: -s.y, at: s.left, to: s.right }));
const read = (list) => spaced(list).map((b) => b.text).join('').replace(/\s+/g, ' ').trim();
const tex = (list, say) => inTex(say(spaced(list)) || read(list));

// ---------- Matrices ----------

// What is raised just after a tall bracket, such as the T of a transpose. It is too high up to be on the line by itself.
function powerAfter(bracket, scraps, say) {
  const size = bracket.own[0].size;
  const list = [];
  let end = bracket.right;
  for (const s of scraps.filter((x) => x.size < size * 0.86 && x.left > bracket.right - 1 && x.y > (bracket.top + bracket.bottom) / 2 + size * 0.4 && x.y < bracket.top + size * 0.3).sort((a, b) => a.left - b.left)) if (s.left - end < size * 0.25) { list.push(s); end = s.right; }
  return list.length ? { own: list, str: `^(${read(list)})`, maths: `^{${tex(list, say)}}`, right: end } : { own: [], str: '', maths: '', right: bracket.right };
}

function madeMatrix(open, close, inside, got, power = { own: [], str: '', maths: '' }) {
  const own = [...open.own, ...(close?.own ?? []), ...inside, ...power.own];
  const kind = KIND[open.sign];
  // Two small rows of one thing each are "n choose 2".
  const small = Math.max(...inside.map((s) => s.size));
  const two = got.maths.length === 2 && got.maths[0].length === 1;
  // The two parts of a fraction are further apart than two rows are.
  const shared = two && (got.rows[0].y - got.rows[1].y) / small > 1.31 && (got.rows[0].y - got.rows[1].y) / small < 1.42;
  const chosen = open.sign === '(' && got.maths.length === 2 && got.maths[0].length === 1 && small < open.own[0].size * 0.86;
  const size = chosen ? open.own[0].size : small;
  const cells = got.maths.map((r) => r.map((c) => (kind === 'cases' ? withWords(c) : c)).join(' & ')).join(' \\\\ ');
  return madeOf([inside[0], ...own.filter((s) => s !== inside[0])], { str: `${open.sign}${got.text}${PARTNER[open.sign] ?? ''}${power.str}`, maths: `${shared ? `${open.sign}\\frac{${got.maths[0][0]}}{${got.maths[1][0]}}${PARTNER[open.sign]}` : chosen ? `\\binom{${got.maths[0][0]}}{${got.maths[1][0]}}` : `\\begin{${kind}} ${cells} \\end{${kind}}`}${power.maths}`, left: open.left, right: power.right ?? close?.right ?? Math.max(...inside.map((s) => s.right)),
    y: (open.top + open.bottom) / 2 - size * 0.25, size, top: Math.max(open.top, highest(inside)), bottom: Math.min(open.bottom, lowest(inside)) });
}

function matrices(items, say) {
  const scraps = scrapsOf(items);
  const tall = brackets(scraps);
  const made = [];
  const used = new Set();
  const pieces = new Set(tall.flatMap((b) => b.own));
  for (const open of tall) {
    if (used.has(open) || !KIND[open.sign]) continue;
    const size = open.own[0].size;
    const level = (b) => Math.abs(b.top - open.top) < size && Math.abs(b.bottom - open.bottom) < size;
    const next = tall.filter((b) => b.left > open.left + 2 && Math.min(b.top, open.top) - Math.max(b.bottom, open.bottom) > size).sort((a, b) => a.left - b.left)[0];
    const close = PARTNER[open.sign] && next?.sign === PARTNER[open.sign] && level(next) && !used.has(next) ? next : null;
    if (PARTNER[open.sign] && !close) continue;
    let inside = scraps.filter((s) => !pieces.has(s) && s.left >= open.right - 2 && s.y < open.top && s.y > open.bottom - 1 && (close ? s.right <= close.left + 2 : s.left < (next?.left ?? Infinity)));
    if (!close) {
      // What is beside a brace goes on until a wide gap, such as the one before another column of text.
      let end = open.right;
      inside = inside.sort((a, b) => a.left - b.left).filter((s) => { if (s.left - end > s.size * 5) return false; end = Math.max(end, s.right); return true; });
    }
    const over = open.sign === '(' && close && inside.length === 1 && inside[0].item.over;
    if (over) {
      used.add(open).add(close);
      made.push(madeOf([...inside, ...open.own, ...close.own], { str: `(${inside[0].str})`, maths: inside[0].item.maths.replace('\\frac', '\\binom'), left: open.left, right: close.right, y: inside[0].y, size: inside[0].size, top: open.top, bottom: open.bottom }));
      continue;
    }
    let got = inside.length ? grid(inside, say) : null;
    if (!close && (!got || got.maths[0].length > 2)) {
      // What is said after both rows, as in "for all n", is on the line through the middle and after everything else.
      const middle = (open.top + open.bottom) / 2 - size * 0.25;
      const rest = inside.filter((s) => Math.abs(s.y - middle) > size * 0.3);
      const end = Math.max(...rest.map((s) => s.right));
      if (rest.length && rest.length < inside.length && inside.every((s) => rest.includes(s) || s.left > end - 1)) { inside = rest; got = grid(inside, say); }
    }
    if (!got || (!close && got.maths[0].length > 2)) continue;
    used.add(open).add(close);
    const power = close ? powerAfter(close, scraps.filter((s) => !pieces.has(s)), say) : undefined;
    power?.own.forEach((s) => pieces.add(s));
    made.push(madeMatrix(open, close, inside, got, power));
  }
  // Any other tall bracket is only a bracket, on the line that goes through its middle.
  for (const b of tall) {
    if (used.has(b) || b.sign === '|') continue;
    const power = /[)\]}]/.test(b.sign) ? powerAfter(b, scraps.filter((s) => !pieces.has(s)), say) : { own: [], str: '', right: b.right };
    power.own.forEach((s) => pieces.add(s));
    made.push(madeOf([...b.own, ...power.own], { str: `${b.sign}${power.str}`, maths: power.maths && `${b.sign}${power.maths}`, left: b.left, right: power.right, y: (b.top + b.bottom) / 2 - b.own[0].size * 0.25, size: b.own[0].size, top: b.top, bottom: b.bottom }));
  }
  return swapped(items, made);
}

// Browsers draw a bracket two rows tall as an ordinary one.
function lowMatrices(given, say) {
  if (!given.some((i) => /[([]\s*$/.test(i.str || ''))) return given;
  const items = split(given);
  const scraps = scrapsOf(items);
  const made = [];
  for (const [n, a] of scraps.entries()) {
    const sign = a.str.trim();
    if (sign !== '(' && sign !== '[') continue;
    const b = scraps.slice(n + 1, n + 40).find((s) => s.str.trim() === PARTNER[sign] && Math.abs(s.y - a.y) < 1 && s.left > a.right);
    const inside = b ? scraps.filter((s) => s !== a && s !== b && s.left >= a.right - 1.5 && s.right <= b.left + 3 && Math.abs(s.y - a.y) < a.size * 1.1) : [];
    // Nothing is on the line of the brackets themselves, and there is a row above it and a row below.
    const got = inside.length > 1 && !inside.some((s) => Math.abs(s.y - a.y) < a.size * 0.25 || /[()[\]]/.test(s.str)) && grid(inside, say);
    if (!got || got.rows.length !== 2 || Math.abs((got.rows[0].y + got.rows[1].y) / 2 - a.y) > a.size * 0.3) continue;
    made.push(madeMatrix({ sign, left: a.left, right: a.right, top: a.y + a.size * 1.2, bottom: a.y - a.size * 0.7, own: [a] }, { right: b.right, own: [b] }, inside, got));
  }
  return made.length ? swapped(items, made) : given;
}

// From the top down, and along each row. Things on one row can be a hair higher or lower than each other.
const inRows = (list) => {
  const rows = [];
  for (const s of [...list].sort((a, b) => b.y - a.y)) { const row = rows.at(-1); if (row && row[0].y - s.y < 0.6) row.push(s); else rows.push([s]); }
  return rows.flatMap((r) => r.sort((a, b) => a.left - b.left));
};

// ---------- Sums and other big signs ----------

const BIG = { '∑': 'sum', '∏': 'prod', '∐': 'coprod', '⋃': 'bigcup', '⋂': 'bigcap', '⨆': 'bigsqcup', '⨁': 'bigoplus', '⨂': 'bigotimes', '⋀': 'bigwedge', '⋁': 'bigvee', '∫': 'int', '∮': 'oint' };
const UNDER = /^(?:lim|max|min|sup|inf|argmax|argmin|lim (?:sup|inf))$/;

function limits(items, say) {
  const scraps = scrapsOf(items);
  const made = [];
  const taken = new Set();
  for (const o of scraps) {
    const name = BIG[o.str.trim()];
    if (!name && !UNDER.test(o.str.trim())) continue;
    let beside = /int$/.test(name);
    // Small, next to each other, and right above or below the sign, or to its right for an integral.
    const near = scraps.filter((s) => s !== o && !taken.has(s) && s.size < o.size * 0.86 && Math.abs(s.y - o.y) < o.size * 2.4 && (beside ? s.left > o.left : s.right > o.left - o.size * 2 && s.left < o.right + o.size * 2));
    const part = (from, to) => {
      const list = near.filter((s) => (s.y - o.y) / o.size > from && (s.y - o.y) / o.size < to).sort((a, b) => a.left - b.left);
      if (beside && !/int$/.test(name)) while (list.length && list[0].left < o.right - o.size * 0.6) list.shift();
      if (!list.length || (beside && list[0].left > o.right + o.size * (/int$/.test(name) ? 1 : 0.3))) return [];
      const middle = (o.left + o.right) / 2;
      let k = list.reduce((a, s, i) => (Math.abs((s.left + s.right) / 2 - middle) < Math.abs((list[a].left + list[a].right) / 2 - middle) ? i : a), 0);
      if (beside) k = 0;
      let [a, b] = [k, k];
      while (!beside && a && list[a].left - list[a - 1].right < o.size * 0.35) a -= 1;
      while (b < list.length - 1 && list[b + 1].left - list[b].right < o.size * 0.35) b += 1;
      const run = list.slice(a, b + 1);
      // Centred on the sign, when that is where it belongs.
      return beside || Math.abs((run[0].left + Math.max(...run.map((s) => s.right))) / 2 - middle) < o.size * 0.45 ? run : [];
    };
    let [over, under] = beside ? [part(0.45, 2.2), part(-1.6, -0.35)] : [name ? part(0.85, 2.3) : [], part(name ? -2.3 : -1.3, name ? -0.75 : -0.4)];
    // In a line of words they are to the right of a sum as well.
    if (name && !beside && !over.length && !under.length) { beside = true; [over, under] = [part(0.15, 1.3), part(-1.2, -0.1)]; }
    if (!over.length && !under.length) continue;
    const own = [o, ...over, ...under];
    own.forEach((s) => taken.add(s));
    const command = name ?? { 'lim sup': 'limsup', 'lim inf': 'liminf' }[o.str.trim()] ?? (/^arg/.test(o.str) ? `operatorname{${o.str.trim()}}` : o.str.trim());
    made.push(madeOf(own, { str: `${o.str.trim()}${under.length ? `_(${read(under)})` : ''}${over.length ? `^(${read(over)})` : ''}`, maths: `\\${command}${under.length ? `_{${tex(under, say)}}` : ''}${over.length ? `^{${tex(over, say)}}` : ''}`, left: Math.min(...own.map((s) => s.left)), right: Math.max(...own.map((s) => s.right)), y: o.y, size: o.size, top: highest(own), bottom: lowest(own) }));
  }
  return swapped(items, made);
}

// ---------- Fractions ----------

// A fraction on a line of its own has its top and bottom at set heights above and below the line, 0.68 and 0.69 of the letters'
// size in TeX, and both are centred on it. What is next to it says where that line is.
function fractions(items, say) {
  const scraps = scrapsOf(items);
  const made = [];
  const taken = new Set();
  const runs = [];
  // Full-sized scraps next to each other at one height, with the small ones that belong to them.
  for (const s of inRows(scraps)) {
    const run = runs.find((r) => Math.abs(r.y - s.y) < s.size * 0.08 && s.size > r.size * 0.95 && s.size < r.size * 1.05 && s.left - r.right < s.size * 0.5 && s.left > r.right - s.size * 0.2);
    if (run) { run.list.push(s); run.right = Math.max(run.right, s.right); } else runs.push({ y: s.y, size: s.size, left: s.left, right: s.right, list: [s] });
  }
  const main = Math.max(...Object.entries(scraps.reduce((n, s) => { const k = Math.round(s.size); n[k] = (n[k] || 0) + s.str.length; return n; }, {})).sort((a, b) => b[1] - a[1]).slice(0, 1).map(([k]) => Number(k)));
  let full = runs.filter((r) => r.size > main * 0.9);
  const small = scraps.filter((s) => s.size < main * 0.86);
  // Indexes and powers widen the run they are on.
  const widen = () => { for (const r of full) for (const s of small.sort((a, b) => a.left - b.left)) if (Math.abs(s.y - r.y) < r.size * 0.5 && s.left > r.left && s.left - r.right < r.size * 0.25 && !r.list.includes(s)) { r.list.push(s); r.right = Math.max(r.right, s.right); } };
  widen();
  // That can close the gap to the next one.
  full = inRows(full).reduce((out, r) => {
    const last = out.findLast((l) => Math.abs(l.y - r.y) < r.size * 0.08 && Math.abs(l.size - r.size) < r.size * 0.05 && r.left - l.right < r.size * 0.5 && r.left > l.right - r.size * 0.2);
    if (last) { last.list.push(...r.list.filter((s) => !last.list.includes(s))); last.right = Math.max(last.right, r.right); return out; }
    return [...out, r];
  }, []);
  widen();
  for (const top of full) {
    const bottom = full.find((b) => { const d = (top.y - b.y) / top.size; return d > 1.25 && d < 1.55 && Math.abs((b.left + b.right) - (top.left + top.right)) < top.size * 0.3; });
    if (!bottom || [...top.list, ...bottom.list].some((s) => taken.has(s))) continue;
    const [left, right, size] = [Math.min(top.left, bottom.left), Math.max(top.right, bottom.right), top.size];
    const on = (y) => Math.abs((top.y - y) / size - 0.68) < 0.1 && Math.abs((y - bottom.y) / size - 0.69) < 0.12;
    const beside = scraps.filter((s) => !top.list.includes(s) && !bottom.list.includes(s) && s.size > size * 0.9 && on(s.y) && ((s.right <= left + 1 && left - s.right < size * 0.75) || (s.left >= right - 1 && s.left - right < size * 0.75)));
    if (!beside.length || beside.some((s) => /\{\s*$/.test(s.str))) continue;
    const own = [...top.list, ...bottom.list];
    own.forEach((s) => taken.add(s));
    const wrap = (t) => (/^[\w.]+$/.test(t) ? t : `(${t})`);
    made.push(madeOf(own, { str: `${wrap(read(top.list))}/${wrap(read(bottom.list))}`, maths: `\\frac{${tex(top.list, say)}}{${tex(bottom.list, say)}}`, left, right, y: beside[0].y, size, top: highest(own), bottom: lowest(own) }));
  }
  return swapped(items, made);
}

// A small fraction in a line of words or in a matrix: one small thing over another. After a letter they'd be its power and index.
function smallFractions(items, say) {
  const scraps = scrapsOf(items);
  const sizes = scraps.map((s) => s.size).sort((a, b) => a - b);
  const main = sizes[Math.floor(sizes.length * 0.6)] ?? 0;
  const small = scraps.filter((s) => s.size < main * 0.86 && s.size > main * 0.6);
  if (small.length < 2) return items;
  const runs = [];
  for (const s of inRows(small)) {
    const run = runs.find((r) => Math.abs(r.y - s.y) < 0.6 && s.left - r.right < s.size * 0.4 && s.left > r.right - 1);
    if (run) { run.list.push(s); run.right = s.right; } else runs.push({ y: s.y, left: s.left, right: s.right, list: [s] });
  }
  const made = [];
  const taken = new Set();
  for (const top of runs) {
    const bottom = runs.find((b) => { const d = (top.y - b.y) / main; return d > 0.62 && d < 0.9 && Math.abs(b.left + b.right - top.left - top.right) < main * 0.2; });
    if (!bottom || taken.has(top) || taken.has(bottom)) continue;
    const y = bottom.y + (top.y - bottom.y) * 0.467;
    const left = Math.min(top.left, bottom.left);
    const before = scraps.filter((s) => s.size >= main * 0.86 && s.right <= left + 1 && left - s.right < main * 0.12 && Math.abs(s.y - y) < main * 0.3);
    if (before.some((s) => /[\p{L}\d)\]}|′∑∏∫]\s*$/u.test(s.str))) continue;
    taken.add(top).add(bottom);
    made.push(madeOf([...top.list, ...bottom.list], { str: `${read(top.list)}/${read(bottom.list)}`, maths: `\\frac{${tex(top.list, say)}}{${tex(bottom.list, say)}}`, left, right: Math.max(top.right, bottom.right), y, size: main, top: highest(top.list), bottom: lowest(bottom.list) }));
    // "n choose 2" has no line between the two, and a little more room.
    if ((top.y - bottom.y) / main > 0.765) made.at(-1).item.over = true;
  }
  return swapped(items, made);
}

// A root's sign hangs from above what it is the root of. This brings it down to that line.
function roots(items) {
  const scraps = scrapsOf(items);
  return items.map((item, k) => {
    if (item.str?.trim() !== '√') return item;
    const own = scraps.find((s) => s.k === k);
    const next = own && scraps.filter((s) => s !== own && s.str.trim() !== '√' && Math.abs(s.left - own.right) < own.size * 0.2 && own.y - s.y > -own.size * 0.9 && own.y - s.y < own.size * 1.6).sort((a, b) => Math.abs(a.y - own.y) - Math.abs(b.y - own.y))[0];
    return next && Math.abs(next.y - own.y) > 0.5 ? { ...item, transform: [...item.transform.slice(0, 5), next.y] } : item;
  });
}

// `say` gives some scraps side by side as LaTeX, or '' when they are only words. It is the one for lines, in lines.js.
export function joinFormulas(items, say) {
  return fractions(lowMatrices(matrices(smallFractions(limits(roots(items), say), say), say), say), say);
}

// ---------- Signs from TeX's font for big ones ----------

// It has no letters, so a PDF says "X" for a sum and "Z" for an integral. By the place each has in the font, with how far down it
// hangs from where it is put. Brackets come in four sizes.
const PLACES = [];
const four = (at, signs, reach) => [...signs].forEach((c, i) => { PLACES[at + i] = [c, reach]; });
four(0x00, '()[]⌊⌋⌈⌉{}⟨⟩', 1.2); four(0x10, '()', 1.8); four(0x12, '()[]⌊⌋⌈⌉{}⟨⟩', 2.4); four(0x20, '()[]⌊⌋⌈⌉{}⟨⟩', 3); four(0x44, '⟨⟩', 1.8); four(0x68, '[]⌊⌋⌈⌉{}', 1.8);
PLACES[0x0c] = ['|', 0.6]; PLACES[0x0d] = ['‖', 0.6];
four(0x46, '⨆⨆', 1); four(0x48, '∮', 1.11); four(0x49, '∮', 2.22); four(0x4a, '⨀⨀⨁⨁⨂⨂', 1.2); four(0x50, '∑∏', 1); four(0x52, '∫', 1.11); four(0x53, '⋃⋂⨄⋀⋁', 1); four(0x58, '∑∏', 1.4); four(0x5a, '∫', 2.22); four(0x5b, '⋃⋂⨄⋀⋁', 1.4); four(0x60, '∐', 1); four(0x61, '∐', 1.4); four(0x70, '√√√√', 1.2);

// How far a sign goes down can be told from how wide it is, when the font says what it is but not which size.
const WIDE = { '(': [0.458, 0.597, 0.736, 0.792], '[': [0.417, 0.472, 0.528, 0.583], '{': [0.583, 0.667, 0.75, 0.806] };
const LARGE = { '∑': 1.25, '∏': 1.1, '∐': 1.1, '∫': 0.51, '∮': 0.51 };
function bySize(sign, wide) {
  const like = WIDE[{ ')': '(', ']': '[', '}': '{' }[sign] ?? sign];
  if (like) return [sign, [1.2, 1.8, 2.4, 3][like.reduce((a, w, i) => (Math.abs(w - wide) < Math.abs(like[a] - wide) ? i : a), 0)]];
  return BIG[sign] ? [sign, (/[∫∮]/.test(sign) ? [1.11, 2.22] : [1, 1.4])[wide > (LARGE[sign] ?? 0.97) ? 1 : 0]] : null;
}

const TALL = /(?:^|\+)(?:cmex|euex|mtex|txex|pxex|lmex|lmmathextension)/i;
// Two signs that TeX draws as a stroke and then another sign. The stroke has no letter, so a PDF says 6 or 7 for it, or only the stroke.
const STRUCK = { '=': '≠', '∈': '∉', '⊂': '⊄', '⊆': '⊈', '≡': '≢', '∼': '≁', '→': '↛' };
function whole(items, fontOf) {
  const signs = new Map();
  const isSign = (name) => { if (!signs.has(name)) signs.set(name, /(?:^|\+)(?:cmsy|cmbsy|lmsy|lmmathsymbols)/i.test(fontOf(name).name || '')); return signs.get(name); };
  const out = [];
  for (const i of items) {
    const before = out.findLastIndex((x) => x.str?.trim());
    const mark = out[before]?.str;
    const first = i.str?.[0];
    const joined = first && before >= out.length - 3 && (((mark === '6' && isSign(out[before].fontName)) || mark === '\u0338') ? STRUCK[first] : mark === '7' && first === '→' && isSign(out[before].fontName) ? '↦' : null);
    if (joined) { const [m] = out.splice(before); out.push({ ...i, str: joined + i.str.slice(1), width: i.width + Math.max(0, i.transform[4] - m.transform[4]), transform: [...i.transform.slice(0, 4), m.transform[4], i.transform[5]] }); } else out.push(i);
  }
  return out;
}

export function withTallSigns(given, fontOf) {
  // Two brackets back to back come as one scrap.
  const items = whole(given, fontOf).flatMap((i) => {
    const signs = [...(i.str ?? '')].filter((c) => c !== ' ' || i.str === c);
    if (signs.length < 2 || !TALL.test(fontOf(i.fontName).name || '')) return [i];
    return signs.map((str, k) => ({ ...i, str, width: i.width / signs.length, transform: [...i.transform.slice(0, 4), i.transform[4] + i.width / signs.length * k, i.transform[5]] }));
  });
  const fonts = new Map();
  for (const i of items) if (i.str?.trim() || /^[ \u0000-\u001f]$/.test(i.str || '')) { if (!fonts.has(i.fontName)) fonts.set(i.fontName, TALL.test(fontOf(i.fontName).name || '') ? '' : null); const was = fonts.get(i.fontName); if (was !== null) fonts.set(i.fontName, was + i.str); }
  if (![...fonts.values()].some((v) => v)) return items;
  // Some files do say what its signs are. Then there are no letters, and a bracket that opens is closed by its own kind.
  const placed = new Set([...fonts].filter(([, v]) => v && (/[\u0000-\u001fA-Za-z!"#$%&'*+`]/.test(v) || (v.includes('(') && !v.includes(')')))).map(([k]) => k));
  return items.map((i) => {
    if (!fonts.get(i.fontName) || [...(i.str ?? '')].length !== 1) return i;
    const [sign, reach] = (i.str === ' ' && !i.height ? null : placed.has(i.fontName) ? PLACES[i.str.charCodeAt(0)] : bySize(i.str, i.width / sized(i))) ?? [];
    if (!sign) return i;
    const [a, b, c, d, x, y] = i.transform;
    const size = sized(i);
    // Onto the line it is read on, which its middle is a little above.
    return { ...i, str: sign, reach, top: y, transform: [a, b, c, d, x, y - size * (reach / 2 + 0.25)] };
  });
}

// Whether a page may have such signs, so that fonts are only looked up when they have to be.
export const mayBeTall = (items) => items.some((i) => i.height > 0 && /^[\u0000-\u001f\uf8eb-\uf8fe (){}[\]!"#67PQRSTUVWXYZ∑∏∫\u0338]$/.test(i.str || ''));
