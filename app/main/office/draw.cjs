// What PowerPoint and Word files have in common: colours, pictures, letters from symbol fonts, and the parts of the file.
const fs = require('node:fs');
const path = require('node:path');
const { parse, nodes, kid, kids, into } = require('./xml.cjs');

const PT = 12700;
const pt = (emu) => Math.round((Number(emu) || 0) / PT * 100) / 100;

// The parts of an unzipped file. `to(part)` gives what each of a part's links points at, by id.
function opened(dir) {
  const root = fs.realpathSync(dir);
  const at = (part) => {
    const full = path.resolve(root, part);
    return full.startsWith(root + path.sep) && fs.existsSync(full) && fs.realpathSync(full).startsWith(root + path.sep) ? full : null;
  };
  const made = new Map();
  const read = (part) => {
    if (!part) return null;
    if (!made.has(part)) { const full = at(part); made.set(part, full ? parse(fs.readFileSync(full, 'utf8')) : null); }
    return made.get(part);
  };
  const links = (part) => {
    if (!part) return [];
    const [dirname, base] = [path.posix.dirname(part), path.posix.basename(part)];
    return kids(read(`${dirname}/_rels/${base}.rels`), 'Relationship').map((r) => {
      const outside = r.at.TargetMode === 'External';
      return { id: r.at.Id, type: (r.at.Type || '').split('/').at(-1), to: outside ? null : r.at.Target.startsWith('/') ? r.at.Target.slice(1) : path.posix.normalize(`${dirname}/${r.at.Target}`) };
    });
  };
  return { at, read, links, link: (part, id) => links(part).find((l) => l.id === id)?.to ?? null, one: (part, type) => links(part).find((l) => l.type === type)?.to ?? null };
}

// ---------- Colours ----------

const NAMED = { black: '000000', white: 'FFFFFF', red: 'FF0000', green: '008000', blue: '0000FF', yellow: 'FFFF00', gray: '808080', grey: '808080', orange: 'FFA500', purple: '800080', navy: '000080', darkBlue: '00008B', darkRed: '8B0000', darkGreen: '006400', lightGray: 'D3D3D3', cyan: '00FFFF', magenta: 'FF00FF' };
const hsl = (rgb) => {
  const [r, g, b] = rgb.map((v) => v / 255);
  const [max, min] = [Math.max(r, g, b), Math.min(r, g, b)];
  const [l, d] = [(max + min) / 2, max - min];
  if (!d) return [0, 0, l];
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, d / (1 - Math.abs(2 * l - 1)), l];
};
const rgb = ([h, s, l]) => [0, 8, 4].map((n) => { const k = (n + h * 12) % 12; return 255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))); });
const one = (v) => Math.min(1, Math.max(0, v));

// The colour inside a fill, line or text mark, as CSS. `theme` has the file's own colours by name, `own` is what phClr means.
function colour(node, theme = {}, own = null) {
  const c = nodes(node).find((k) => /^a:(?:srgb|scheme|sys|prst|scrgb|hsl)Clr$/.test(k.name));
  if (!c) return null;
  const v = c.at.val;
  const from = { 'a:srgbClr': () => v, 'a:schemeClr': () => (v === 'phClr' ? own : theme[v]), 'a:sysClr': () => c.at.lastClr ?? '000000', 'a:prstClr': () => NAMED[v] ?? '808080',
    'a:scrgbClr': () => ['r', 'g', 'b'].map((k) => Math.round(one(parseFloat(c.at[k]) / 100000) * 255).toString(16).padStart(2, '0')).join(''), 'a:hslClr': () => '808080' }[c.name]();
  const hex = /^#?([\da-f]{6})/i.exec(from ?? '')?.[1];
  if (!hex) return null;
  let now = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  let alpha = 1;
  for (const m of nodes(c)) {
    const by = Number(m.at.val) / 100000;
    const [h, s, l] = hsl(now);
    if (m.name === 'a:lumMod') now = rgb([h, s, one(l * by)]);
    else if (m.name === 'a:lumOff') now = rgb([h, s, one(l + by)]);
    else if (m.name === 'a:satMod') now = rgb([h, one(s * by), l]);
    else if (m.name === 'a:tint') now = now.map((x) => 255 * ((x / 255) ** 2.2 * by + 1 - by) ** (1 / 2.2));
    else if (m.name === 'a:shade') now = now.map((x) => x * by ** (1 / 2.2));
    else if (m.name === 'a:alpha') alpha = by;
  }
  const out = `#${now.map((x) => Math.round(Math.min(255, Math.max(0, x))).toString(16).padStart(2, '0')).join('')}`;
  return alpha < 1 ? `${out}${Math.round(one(alpha) * 255).toString(16).padStart(2, '0')}` : out;
}

// The theme's own colours and fonts, and the names a master gives them.
function themeOf(node, map = {}) {
  const colours = {};
  for (const c of nodes(into(node, 'a:themeElements', 'a:clrScheme'))) colours[c.name.slice(2)] = colour(c) ?? '#000000';
  const MAP = { bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2', ...map };
  for (const [name, to] of Object.entries(MAP)) if (colours[to]) colours[name] = colours[to];
  const fonts = into(node, 'a:themeElements', 'a:fontScheme');
  return { colours, major: into(fonts, 'a:majorFont', 'a:latin')?.at.typeface || 'Calibri', minor: into(fonts, 'a:minorFont', 'a:latin')?.at.typeface || 'Calibri' };
}

// A fill as a CSS background, 'none' when it says there is none, or null when it doesn't say.
function fillOf(node, theme, own, picture = () => null) {
  const f = kid(node, 'a:noFill', 'a:solidFill', 'a:gradFill', 'a:blipFill', 'a:pattFill');
  if (!f) return null;
  if (f.name === 'a:solidFill') return colour(f, theme, own);
  if (f.name === 'a:pattFill') return colour(kid(f, 'a:bgClr'), theme, own);
  if (f.name === 'a:gradFill') {
    const stops = kids(kid(f, 'a:gsLst'), 'a:gs').map((g) => [Number(g.at.pos) / 1000, colour(g, theme, own)]).filter(([, c]) => c).sort((a, b) => a[0] - b[0]);
    if (stops.length < 2) return stops[0]?.[1] ?? null;
    const turn = Number(kid(f, 'a:lin')?.at.ang ?? 5400000) / 60000 + 90;
    return kid(f, 'a:path') ? `radial-gradient(${stops.map(([p, c]) => `${c} ${p}%`).join(', ')})` : `linear-gradient(${turn}deg, ${stops.map(([p, c]) => `${c} ${p}%`).join(', ')})`;
  }
  if (f.name === 'a:blipFill') { const src = picture(kid(f, 'a:blip')); return src ? `url("${src}") center / 100% 100% no-repeat` : null; }
  return 'none';
}

// ---------- Letters from symbol fonts ----------

const spread = (from, to) => Object.fromEntries([...from].map((c, i) => [c, [...to][i]]));
const SYMBOL = spread('abcdefghijklmnopqrstuvwxyzABCDEFGHIKLMNOPQRSTUWXYZ·°±´¸¹º»£³¥®¬­¯ÎÏÇÈÌÍÉÊÆ"$\'@Ñ¶òåÕÖ×Þßàá«Û', 'αβχδεφγηιϕκλμνοπθρστυϖωξψζΑΒΧΔΕΦΓΗΙΚΛΜΝΟΠΘΡΣΤΥΩΞΨΖ•°±×÷≠≡≈≤≥∞→←↑↓∈∉∩∪⊂⊆⊃⊇∅∀∃∋≅∇∂∫∑∏√⋅⇒⇓◊⟨↔⇔');
const DINGS = { à: '→', ß: '←', á: '↑', â: '↓', ó: '↔', è: '➔', ð: '⇨', ï: '⇦', ó: '⇔', ü: '✓', û: '✗', þ: '☑', ý: '☒', o: '□', q: '❑', n: '■', l: '●', '§': '▪', '·': '•', Ø: '➢', v: '❖', w: '◆', J: '☺', L: '☹', '¨': '◻', r: '❑', u: '◆', m: '○', '=': '•', '-': '•', '(': '☎' };

// Symbol fonts keep their pictures in the places of ordinary letters, or in a range of their own.
function symbols(text, font) {
  const map = /^symbol$/i.test(font || '') ? SYMBOL : /^(?:wingdings|webdings)/i.test(font || '') ? DINGS : null;
  return [...text].map((c) => {
    const own = c >= '\uf000' && c <= '\uf0ff';
    const as = own ? String.fromCharCode(c.charCodeAt(0) - 0xf000) : c;
    return map ? map[as] ?? as : own ? SYMBOL[as] ?? '•' : c;
  }).join('');
}

// ---------- Fonts ----------

// A Mac without Office has no Calibri or Cambria, and what stands in for them is wider, so it is drawn a little smaller.
const FONTS = `@font-face { font-family: 'Narrow'; src: local('Helvetica Neue'), local('Arial'), local('Liberation Sans'); size-adjust: 91%; }
@font-face { font-family: 'Narrow'; font-weight: bold; src: local('Helvetica Neue Bold'), local('Arial Bold'), local('Liberation Sans Bold'); size-adjust: 91%; }`;
const MONO = /consol|courier|mono|menlo|monaco|code/i;
const SERIF = /times|cambria|georgia|garamond|palatino|book|serif|roman|century|minion|cmr/i;
const fontOf = (name) => {
  const own = String(name).replace(/["\\;{}<>]/g, '');
  if (MONO.test(own)) return `'${own}', Menlo, 'Liberation Mono', monospace`;
  if (/sans/i.test(own) || !SERIF.test(own)) return `'${own}', ${/^(?:calibri|aptos|corbel|candara|segoe|gill|tw cen)/i.test(own) ? "Carlito, 'Narrow', " : ''}'Helvetica Neue', Arial, sans-serif`;
  return `'${own}', ${/cambria/i.test(own) ? 'Caladea, ' : ''}'Times New Roman', serif`;
};

// Pictures a web page can show. The rest are old Windows drawings.
const SHOWS = /\.(?:png|jpe?g|gif|svg|webp|bmp)$/i;

module.exports = { PT, pt, opened, colour, themeOf, fillOf, symbols, FONTS, fontOf, MONO, SHOWS };
