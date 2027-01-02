// Lays out a Word file as a web page, which is then saved as a PDF.
const { nodes, kid, kids, into, deep, words, safe } = require('./xml.cjs');
const { pt, opened, themeOf, symbols, FONTS, fontOf, SHOWS } = require('./draw.cjs');
const { chartPicture } = require('./charts.cjs');
const { mathml } = require('./maths.cjs');
const { numbered } = require('./slides.cjs');

const num = (v, or) => (v === undefined || !Number.isFinite(Number(v)) ? or : Number(v));
const on = (node) => !!node && !['0', 'false', 'none', 'off'].includes(node.at['w:val']);
const ink = (v) => (/^[\da-f]{6}$/i.test(v ?? '') ? `#${v}` : null);
const twips = (v, or = 0) => Math.round(num(v, or * 20) / 2) / 10;
const FORMS = { decimal: 'arabicPlain', lowerLetter: 'alphaLc', upperLetter: 'alphaUc', lowerRoman: 'romanLc', upperRoman: 'romanUc', decimalZero: 'arabicPlain' };
const HIGH = { yellow: '#ffff00', green: '#00ff00', cyan: '#00ffff', magenta: '#ff00ff', lightGray: '#d3d3d3' };

function documentPage(dir) {
  const files = opened(dir);
  const MAIN = files.links('word/document.xml').length || files.read('word/document.xml') ? 'word/document.xml' : files.one('', 'officeDocument');
  const main = files.read(MAIN);
  const all = kid(main, 'w:body');
  if (!all) throw new Error('That is not a Word file.');
  const near = (type) => files.one(MAIN, type);
  const theme = themeOf(files.read(near('theme')));
  const styles = files.read(near('styles'));
  const byId = new Map(kids(styles, 'w:style').map((s) => [s.at['w:styleId'], s]));
  const usual = kids(styles, 'w:style').find((s) => s.at['w:type'] === 'paragraph' && s.at['w:default'] === '1');
  let lost = 0;

  // A style and every style it builds on, the most general first.
  const chain = (id, seen = new Set()) => { const s = byId.get(id); if (!s || seen.has(id)) return []; seen.add(id); return [...chain(kid(s, 'w:basedOn')?.at['w:val'], seen), s]; };
  const defaults = kid(styles, 'w:docDefaults');

  // ---------- Lists ----------
  const numbering = files.read(near('numbering'));
  const abstract = new Map(kids(numbering, 'w:abstractNum').map((a) => [a.at['w:abstractNumId'], a]));
  const lists = new Map(kids(numbering, 'w:num').map((n) => [n.at['w:numId'], n]));
  const counts = new Map();
  const levelOf = (list, level) => {
    const own = kids(list, 'w:lvlOverride').find((o) => o.at['w:ilvl'] === String(level));
    let from = abstract.get(kid(list, 'w:abstractNumId')?.at['w:val']);
    const linked = kid(from, 'w:numStyleLink')?.at['w:val'];
    if (linked) from = [...abstract.values()].find((a) => kid(a, 'w:styleLink')?.at['w:val'] === linked) ?? from;
    return { lvl: kid(own, 'w:lvl') ?? kids(from, 'w:lvl').find((l) => l.at['w:ilvl'] === String(level)), start: kid(own, 'w:startOverride')?.at['w:val'], from };
  };
  function markOf(numPr) {
    const [id, level] = [kid(numPr, 'w:numId')?.at['w:val'], num(kid(numPr, 'w:ilvl')?.at['w:val'], 0)];
    const list = lists.get(id);
    if (!list || id === '0') return null;
    const { lvl, start, from } = levelOf(list, level);
    if (!lvl) return null;
    // Lists made from the same one carry on counting together, unless one says where it starts.
    const key = start !== undefined ? `n${id}` : `a${from?.at['w:abstractNumId']}`;
    if (!counts.has(key)) counts.set(key, []);
    const now = counts.get(key);
    const first = (l) => num(levelOf(list, l).start ?? kid(levelOf(list, l).lvl, 'w:start')?.at['w:val'], 1);
    now.length = Math.min(now.length, level + 1);
    for (let l = 0; l < level; l += 1) now[l] ??= first(l);
    now[level] = now[level] === undefined ? first(level) : now[level] + 1;
    const form = (l) => kid(levelOf(list, l).lvl, 'w:numFmt')?.at['w:val'] ?? 'decimal';
    const face = into(lvl, 'w:rPr', 'w:rFonts')?.at['w:ascii'];
    const text = kid(lvl, 'w:lvlText')?.at['w:val'] ?? '';
    const legal = on(kid(lvl, 'w:isLgl')) && kid(lvl, 'w:isLgl');
    return { lvl, text: form(level) === 'bullet' ? symbols(text, face) : form(level) === 'none' ? text.replace(/%\d/g, '') : text.replace(/%(\d)/g, (_, l) => numbered(legal ? 'arabicPlain' : FORMS[form(l - 1)] ?? 'arabicPlain', now[l - 1] ?? 1)) };
  }

  // ---------- Words ----------
  const faceOf = (rFonts) => { const t = rFonts?.at['w:asciiTheme']; return t ? (/^major/.test(t) ? theme.major : theme.minor) : rFonts?.at['w:ascii'] ?? rFonts?.at['w:hAnsi']; };
  function look(layers) {
    const last = (...names) => layers.map((l) => kid(l, ...names)).findLast(Boolean);
    const colour = last('w:color');
    return { last, size: num(last('w:sz')?.at['w:val'], 20) / 2, face: layers.map((l) => faceOf(kid(l, 'w:rFonts'))).findLast(Boolean) ?? 'Times New Roman', ink: ink(colour?.at['w:val']) ?? (colour?.at['w:themeColor'] && theme.colours[{ text1: 'tx1', background1: 'bg1', text2: 'tx2', background2: 'bg2', hyperlink: 'hlink' }[colour.at['w:themeColor']] ?? colour.at['w:themeColor']]) };
  }
  const css = (l) => [`font-size:${l.size}pt`, `font-family:${fontOf(l.face)}`, l.ink && `color:${l.ink}`, on(l.last('w:b')) && 'font-weight:bold', on(l.last('w:i')) && 'font-style:italic',
    [on(l.last('w:u')) && 'underline', on(l.last('w:strike')) && 'line-through'].filter(Boolean).join(' ').replace(/(.+)/, 'text-decoration:$1'),
    on(l.last('w:caps')) && 'text-transform:uppercase', on(l.last('w:smallCaps')) && 'font-variant:small-caps',
    l.last('w:highlight') && HIGH[l.last('w:highlight').at['w:val']] && `background:${HIGH[l.last('w:highlight').at['w:val']]}`, ink(l.last('w:shd')?.at['w:fill']) && `background:${ink(l.last('w:shd').at['w:fill'])}`].filter(Boolean).join(';');

  const sourceOf = (from, id) => { const to = id && files.link(from, id); return to && SHOWS.test(to) && files.at(to) ? encodeURI(to) : null; };
  function drawing(node, from) {
    const size = deep(node, 'wp:extent')?.at;
    const [w, h] = [pt(size?.cx), pt(size?.cy)];
    const data = deep(node, 'a:graphicData');
    const chart = files.read(files.link(from, kid(data, 'c:chart')?.at['r:id']));
    const plot = chart && chartPicture(chart, w, h, theme.colours);
    if (plot) return `<span class="chart" style="width:${w}pt;height:${h}pt">${plot}</span>`;
    const pictures = [];
    const look_ = (n) => { for (const k of nodes(n)) { if (k.name === 'pic:pic') pictures.push(k); else if (k.name !== 'w:txbxContent') look_(k); } };
    look_(data);
    const side = kid(node, 'wp:anchor') && kid(kid(node, 'wp:anchor'), 'wp:wrapSquare', 'wp:wrapTight', 'wp:wrapThrough') ? into(node, 'wp:anchor', 'wp:positionH', 'wp:align') : null;
    const float = side && words(side) === 'right' ? 'float:right;margin:0 0 6pt 9pt;' : '';
    const shown = pictures.map((p) => {
      const blip = into(p, 'pic:blipFill', 'a:blip');
      const src = sourceOf(from, deep(blip, 'asvg:svgBlip')?.at['r:embed']) ?? sourceOf(from, blip?.at['r:embed']);
      if (!src) { lost += 1; return `<span class="gone" style="width:${w}pt;height:${h}pt"></span>`; }
      const own = into(p, 'pic:spPr', 'a:xfrm', 'a:ext')?.at;
      const [pw, ph] = pictures.length > 1 && own ? [pt(own.cx), pt(own.cy)] : [w, h];
      const cut = Object.fromEntries(['l', 't', 'r', 'b'].map((k) => [k, num(into(p, 'pic:blipFill', 'a:srcRect')?.at[k], 0) / 100000]));
      const [fw, fh] = [pw / Math.max(0.01, 1 - cut.l - cut.r), ph / Math.max(0.01, 1 - cut.t - cut.b)];
      return `<span class="picture" style="${float}width:${pw}pt;height:${ph}pt"><img src="${safe(src)}" style="width:${fw}pt;height:${fh}pt;left:${-cut.l * fw}pt;top:${-cut.t * fh}pt"></span>`;
    }).join('');
    // The words in a text box stand on their own, in a frame.
    const boxes = [...(data ? boxesIn(data) : [])].map((b) => `<div class="box">${blocks(b, from)}</div>`).join('');
    if (!shown && !boxes) lost += 1;
    return shown + boxes;
  }
  function* boxesIn(node) { for (const k of nodes(node)) { if (k.name === 'w:txbxContent') yield k; else if (k.name !== 'mc:Fallback') yield* boxesIn(k); } }

  let notes = [];
  const SKIP = new Set(['w:del', 'w:moveFrom', 'w:instrText', 'w:delText', 'w:rPr', 'w:pPr', 'w:sdtPr', 'w:fldData']);
  function inline(node, base, from) {
    return nodes(node).map((n) => {
      if (SKIP.has(n.name)) return '';
      if (n.name === 'm:oMath' || n.name === 'm:oMathPara') return `<span style="${safe(css(look(base)).replace(/;?font-(?:weight|style):\w+/g, ''))}">${mathml(n)}</span>`;
      if (n.name !== 'w:r') return inline(n, base, from);
      const rPr = kid(n, 'w:rPr');
      const layers = [...base, ...chain(kid(rPr, 'w:rStyle')?.at['w:val']).map((s) => kid(s, 'w:rPr')), rPr].filter(Boolean);
      const l = look(layers);
      if (on(l.last('w:vanish'))) return '';
      const raised = l.last('w:vertAlign')?.at['w:val'];
      const shift = raised === 'superscript' ? 0.35 : raised === 'subscript' ? -0.15 : 0;
      const style = `${css(shift ? { ...l, size: Math.round(l.size * 6.6) / 10 } : l)}${shift ? `;vertical-align:${Math.round(shift * l.size * 10) / 10}pt;line-height:0` : ''}`;
      const held = [];
      const text = nodes(n).map((t) => {
        if (t.name === 'w:t') return safe(symbols(words(t), l.face));
        if (t.name === 'w:tab' || t.name === 'w:ptab') return '<span class="tab">\t</span>';
        if (t.name === 'w:noBreakHyphen') return '-';
        if (t.name === 'w:br') return t.at['w:type'] === 'page' ? '<span class="turn"></span>' : t.at['w:type'] === 'column' ? '' : '<br>';
        if (t.name === 'w:cr') return '<br>';
        if (t.name === 'w:sym') return safe(symbols(String.fromCharCode(parseInt(t.at['w:char'], 16) || 0x2022), t.at['w:font']));
        if (t.name === 'w:drawing') return drawing(t, from);
        if (t.name === 'mc:AlternateContent') { const d = deep(kid(t, 'mc:Choice'), 'w:drawing'); return d ? drawing(d, from) : old(kid(t, 'mc:Fallback'), from); }
        if (t.name === 'w:pict' || t.name === 'w:object') return old(t, from);
        if (t.name === 'w:footnoteReference' || t.name === 'w:endnoteReference') { held.push([t.name.slice(2, -9), t.at['w:id']]); notes.push(held.at(-1)); return `<sup>${notes.length}</sup>`; }
        return '';
      }).join('');
      return text ? `<span style="${safe(style)}">${text}</span>` : '';
    }).join('');
  }

  // Pictures and equations kept in the older way.
  function old(node, from) {
    const image = deep(node, 'v:imagedata');
    const src = image && sourceOf(from, image.at['r:id']);
    const style = deep(node, 'v:shape')?.at.style ?? '';
    const size = (k) => num(new RegExp(`(?:^|;)\\s*${k}:\\s*([\\d.]+)pt`).exec(style)?.[1], 0);
    if (src) return `<span class="picture" style="width:${size('width')}pt;height:${size('height')}pt"><img src="${safe(src)}" style="width:100%;height:100%"></span>`;
    const boxes = [...boxesIn(node)];
    if (boxes.length) return boxes.map((b) => `<div class="box">${blocks(b, from)}</div>`).join('');
    if (image) { lost += 1; return `<span class="gone" style="width:${size('width') || 40}pt;height:${size('height') || 12}pt"></span>`; }
    return /"?#_x0000_t32|o:hr/.test(JSON.stringify(nodes(node)[0]?.at ?? {})) ? '<hr>' : '';
  }

  // ---------- Paragraphs and tables ----------
  const styleOf = (p) => (p?.name === 'w:p' ? into(p, 'w:pPr', 'w:pStyle')?.at['w:val'] ?? usual?.at['w:styleId'] : null);
  // A tab to a right-hand stop puts what follows it at the right edge, which is where marks such as [5 marks] go.
  function ended(html) {
    const TAB = '<span class="tab">\t</span>';
    const at = html.lastIndexOf(TAB);
    if (at < 0) return null;
    const before = html.slice(0, at);
    const style = /.*<span( style="[^"]*")>/s.exec(before)?.[1] ?? '';
    return [`${before}</span>`, `<span${style}>${html.slice(at + TAB.length)}`];
  }

  function paragraph(p, from, within = [], [above, below] = []) {
    const pPr = kid(p, 'w:pPr');
    const family = chain(styleOf(p));
    const numPr = [...family.map((s) => into(s, 'w:pPr', 'w:numPr')), kid(pPr, 'w:numPr')].filter(Boolean);
    const inList = numPr.length ? { kids: [numPr.map((x) => kid(x, 'w:ilvl')).findLast(Boolean), numPr.map((x) => kid(x, 'w:numId')).findLast(Boolean)].filter(Boolean) } : null;
    const mark = inList && markOf(inList);
    const layers = [into(defaults, 'w:pPrDefault', 'w:pPr'), ...within.map((s) => kid(s, 'w:pPr')), ...family.map((s) => kid(s, 'w:pPr'))].filter(Boolean);
    const set = (name) => Object.assign({}, ...[...layers, kid(mark?.lvl, 'w:pPr'), pPr].map((l) => kid(l, name)?.at));
    const last = (name) => [...layers, pPr].map((l) => kid(l, name)).findLast(Boolean);
    const base = [into(defaults, 'w:rPrDefault', 'w:rPr'), ...within.map((s) => kid(s, 'w:rPr')), ...family.map((s) => kid(s, 'w:rPr'))].filter(Boolean);
    const own = look(base);
    const [space, ind] = [set('w:spacing'), set('w:ind')];
    const line = num(space['w:line'], 240);
    const left = twips(ind['w:left'] ?? ind['w:start']);
    const first = ind['w:hanging'] !== undefined ? -twips(ind['w:hanging']) : twips(ind['w:firstLine']);
    const together = (other) => on(last('w:contextualSpacing')) && styleOf(other) === styleOf(p);
    const style = [`margin:${together(above) ? 0 : twips(space['w:before'])}pt ${twips(ind['w:right'] ?? ind['w:end'])}pt ${together(below) ? 0 : twips(space['w:after'])}pt ${left}pt`, `text-indent:${first}pt`,
      `line-height:${space['w:lineRule'] === 'exact' ? `${line / 20}pt` : Math.round(1.17 * (space['w:lineRule'] === 'atLeast' ? 1 : line / 240) * 100) / 100}`, `font-size:${own.size}pt`, `font-family:${fontOf(own.face)}`,
      `text-align:${{ center: 'center', right: 'right', end: 'right', both: 'justify' }[last('w:jc')?.at['w:val']] ?? 'left'}`, on(last('w:keepNext')) && 'break-after:avoid', on(last('w:pageBreakBefore')) && 'break-before:page',
      ink(last('w:shd')?.at['w:fill']) && `background:${ink(last('w:shd').at['w:fill'])}`,
      ...['top', 'bottom', 'left', 'right'].map((s) => { const b = kid(last('w:pBdr'), `w:${s}`); return b && !['nil', 'none'].includes(b.at['w:val']) && `border-${s}:${Math.max(0.5, num(b.at['w:sz'], 4) / 8)}pt solid ${ink(b.at['w:color']) ?? '#000'};padding-${s}:${num(b.at['w:space'], 1)}pt`; })].filter(Boolean).join(';');
    const inner = inline(p, base, from);
    const body = kids(last('w:tabs'), 'w:tab').some((t) => ['right', 'end'].includes(t.at['w:val'])) ? ended(inner) ?? inner : inner;
    const number = mark?.text ? `<span class="mark" style="${safe(css(look([...base, kid(mark.lvl, 'w:rPr')].filter(Boolean))).replace(/font-family:[^;]*(?:Symbol|Wingdings|Webdings)[^;]*;?/i, ''))};min-width:${Math.max(0, -first)}pt">${safe(mark.text)}${first < 0 ? '' : '&nbsp;'}</span>` : '';
    if (Array.isArray(body)) return `<div class="p ends" style="${safe(style)}"><div>${number}${body[0]}</div><div>${body[1]}</div></div>`;
    return `<div class="p" style="${safe(style)}">${number}${body || (number ? '' : '<br>')}</div>`;
  }

  function table(tbl, from) {
    const pr = kid(tbl, 'w:tblPr');
    const family = chain(kid(pr, 'w:tblStyle')?.at['w:val']);
    const edges = (...list) => Object.assign({}, ...list.filter(Boolean).map((b) => Object.fromEntries(nodes(b).map((e) => [{ start: 'left', end: 'right' }[e.name.slice(2)] ?? e.name.slice(2), e.at]))));
    const outer = edges(...family.map((s) => into(s, 'w:tblPr', 'w:tblBorders')), kid(pr, 'w:tblBorders'));
    const head = family.flatMap((s) => kids(s, 'w:tblStylePr')).filter((s) => s.at['w:type'] === 'firstRow');
    const headed = kid(pr, 'w:tblLook')?.at['w:firstRow'] !== '0' && head.length;
    const widths = kids(kid(tbl, 'w:tblGrid'), 'w:gridCol').map((g) => twips(g.at['w:w']));
    const rows = kids(tbl, 'w:tr', 'w:sdt').flatMap((r) => (r.name === 'w:sdt' ? kids(kid(r, 'w:sdtContent'), 'w:tr') : [r]));
    // Where each cell stands, so that one going on below it can be counted.
    const placed = rows.map((r) => { let x = num(into(r, 'w:trPr', 'w:gridBefore')?.at['w:val'], 0); return kids(r, 'w:tc', 'w:sdt').flatMap((c) => (c.name === 'w:sdt' ? kids(kid(c, 'w:sdtContent'), 'w:tc') : [c])).map((c) => { const wide = num(into(c, 'w:tcPr', 'w:gridSpan')?.at['w:val'], 1); const m = into(c, 'w:tcPr', 'w:vMerge'); const out = { c, x, wide, goes: m && m.at['w:val'] !== 'restart' }; x += wide; return out; }); });
    const edge = (b, side) => (b && !['nil', 'none'].includes(b['w:val']) ? `border-${side}:${Math.max(0.5, num(b['w:sz'], 4) / 8)}pt solid ${ink(b['w:color']) ?? '#000'}` : '');
    const html = placed.map((row, i) => `<tr>${row.map(({ c, x, wide, goes }) => {
      if (goes) return '';
      let tall = 1;
      while (placed[i + tall]?.some((o) => o.x === x && o.goes)) tall += 1;
      const own = edges(kid(kid(c, 'w:tcPr'), 'w:tcBorders'));
      const sides = [['top', i ? 'insideH' : 'top'], ['bottom', i + tall < placed.length ? 'insideH' : 'bottom'], ['left', x ? 'insideV' : 'left'], ['right', x + wide < widths.length ? 'insideV' : 'right']].map(([s, k]) => edge(own[s] ?? outer[k], s)).filter(Boolean).join(';');
      const fill = ink(into(c, 'w:tcPr', 'w:shd')?.at['w:fill']) ?? (i === 0 && headed ? ink(head.map((s) => into(s, 'w:tcPr', 'w:shd')?.at['w:fill']).findLast(Boolean)) : null);
      return `<td${wide > 1 ? ` colspan="${wide}"` : ''}${tall > 1 ? ` rowspan="${tall}"` : ''} style="${sides}${fill ? `;background:${fill}` : ''};vertical-align:${{ center: 'middle', bottom: 'bottom' }[into(c, 'w:tcPr', 'w:vAlign')?.at['w:val']] ?? 'top'}">${blocks(c, from, [...family, ...(i === 0 && headed ? head : [])])}</td>`;
    }).join('')}</tr>`).join('');
    const total = widths.reduce((a, b) => a + b, 0);
    return `<table style="${total ? `width:${total}pt;` : ''}${{ center: 'margin-left:auto;margin-right:auto', right: 'margin-left:auto' }[kid(pr, 'w:jc')?.at['w:val']] ?? ''}"><colgroup>${widths.map((w) => `<col style="width:${w}pt">`).join('')}</colgroup>${html}</table>`;
  }

  function blocks(node, from, within = []) {
    return nodes(node).map((n, i, all_) => {
      if (n.name === 'w:p') return paragraph(n, from, within, [all_[i - 1], all_[i + 1]]);
      if (n.name === 'w:tbl') return table(n, from);
      if (n.name === 'w:sdt') return blocks(kid(n, 'w:sdtContent'), from, within);
      if (['w:customXml', 'w:ins', 'w:smartTag'].includes(n.name)) return blocks(n, from, within);
      return n.name === 'm:oMathPara' ? `<div class="p">${mathml(n)}</div>` : '';
    }).join('\n');
  }

  const sect = [...nodes(all)].findLast((n) => n.name === 'w:sectPr') ?? deep(all, 'w:sectPr');
  const [size, room] = [kid(sect, 'w:pgSz')?.at ?? {}, kid(sect, 'w:pgMar')?.at ?? {}];
  const columns = num(kid(sect, 'w:cols')?.at['w:num'], 1);
  let html = blocks(all, MAIN);
  if (columns > 1) html = `<div style="columns:${columns};column-gap:${twips(kid(sect, 'w:cols').at['w:space'], 36)}pt">${html}</div>`;
  const said = notes.map(([kind, id], i) => { const part = near(`${kind}s`); const n = nodes(files.read(part)).find((x) => x.at['w:id'] === id); return n ? `<div class="note"><sup>${i + 1}</sup>${blocks(n, part)}</div>` : ''; });
  if (said.length) html += `<hr>${said.join('')}`;
  const css_ = `@page { size: ${twips(size['w:w'], 595.3)}pt ${twips(size['w:h'], 841.9)}pt; margin: ${['w:top', 'w:right', 'w:bottom', 'w:left'].map((k) => `${Math.max(18, Math.abs(twips(room[k], 72)))}pt`).join(' ')} }
${FONTS}
* { box-sizing: border-box } html, body { margin: 0; -webkit-print-color-adjust: exact }
.p { white-space: pre-wrap; overflow-wrap: break-word; orphans: 2; widows: 2 } .mark { display: inline-block; text-indent: 0 } .tab { tab-size: 36pt }
.ends { display: grid; grid-template-columns: 1fr auto; align-items: end } .ends > :last-child { text-indent: 0 }
.picture, .chart { position: relative; display: inline-block; overflow: hidden; max-width: 100% } .picture img { position: absolute; max-width: none }
.chart svg { position: absolute; inset: 0 } .gone { display: inline-block; border: 1pt dashed #999 } .box { border: 0.5pt solid #666; padding: 4pt 6pt; margin: 6pt 0; text-indent: 0; white-space: normal }
.turn { display: block; break-after: page } table { border-collapse: collapse; max-width: 100%; margin: 0 0 6pt } td { padding: 1pt 5.4pt } tr { break-inside: avoid } .note { font-size: 9pt; display: flex; gap: 4pt } sup { line-height: 0 }`;
  return { html: `<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src file: 'self'; style-src 'unsafe-inline'; font-src 'none'"><style>${css_}</style></head><body>${html}</body></html>`, lost, pages: null };
}

module.exports = { documentPage };
