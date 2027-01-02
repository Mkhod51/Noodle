// Draws a PowerPoint file as a web page with one slide on each printed page, which is then saved as a PDF.
const { nodes, kid, kids, into, deep, words, safe } = require('./xml.cjs');
const { pt, opened, colour, themeOf, fillOf, symbols, FONTS, fontOf, SHOWS } = require('./draw.cjs');
const { outline } = require('./shapes.cjs');
const { chartPicture } = require('./charts.cjs');
const { mathml } = require('./maths.cjs');

const TREE = ['p:sp', 'p:pic', 'p:grpSp', 'p:graphicFrame', 'p:cxnSp', 'mc:AlternateContent', 'dsp:sp'];
const num = (v, or) => (v === undefined || !Number.isFinite(Number(v)) ? or : Number(v));
const roman = (n) => [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']].reduce(([s, left], [v, c]) => { let [out, k] = [s, left]; while (k >= v) { out += c; k -= v; } return [out, k]; }, ['', n])[0];
const letters = (n) => String.fromCharCode(97 + (n - 1) % 26).repeat(Math.ceil(n / 26));
function numbered(type, n) {
  const t = type || 'arabicPeriod';
  const low = /^alpha/.test(t) ? letters(n) : /^roman/.test(t) ? roman(n) : String(n);
  const mark = /Uc/.test(t) ? low.toUpperCase() : low;
  return /ParenBoth/.test(t) ? `(${mark})` : /ParenR/.test(t) ? `${mark})` : /Period/.test(t) ? `${mark}.` : mark;
}

function slidesPage(dir) {
  const files = opened(dir);
  const MAIN = 'ppt/presentation.xml';
  const show = files.read(MAIN);
  if (!show) throw new Error('That is not a PowerPoint file.');
  const [width, height] = [pt(kid(show, 'p:sldSz')?.at.cx ?? 9144000), pt(kid(show, 'p:sldSz')?.at.cy ?? 6858000)];
  let lost = 0;

  // ---------- One slide ----------
  function slide(part) {
    const layoutPart = files.one(part, 'slideLayout');
    const masterPart = files.one(layoutPart, 'slideMaster');
    const [own, layout, master] = [part, layoutPart, masterPart].map((p) => files.read(p));
    const mapped = deep(own, 'a:overrideClrMapping') ?? deep(layout, 'a:overrideClrMapping') ?? kid(master, 'p:clrMap');
    const theme = themeOf(files.read(files.one(masterPart, 'theme')), mapped?.at);
    const fontNamed = (name, or) => fontOf(/^\+mj/.test(name ?? '') ? theme.major : /^\+mn/.test(name ?? '') || !name ? (name ? theme.minor : or ?? theme.minor) : name);

    // Where a placeholder's look comes from: the one it stands for in the layout, then in the master.
    const heldIn = (tree) => kids(into(tree, 'p:cSld', 'p:spTree'), 'p:sp', 'p:pic', 'p:graphicFrame').map((sp) => ({ sp, ph: deep(nodes(sp)[0], 'p:ph') })).filter((x) => x.ph);
    const plainKind = (t) => ({ ctrTitle: 'title', subTitle: 'body', obj: 'body', tbl: 'body', chart: 'body', dgm: 'body', media: 'body', clipArt: 'body', pic: 'body' })[t ?? 'obj'] ?? t;
    const held = { layout: heldIn(layout), master: heldIn(master) };
    const above = (ph) => {
      if (!ph) return [];
      const inLayout = held.layout.find((x) => (x.ph.at.idx ?? '0') === (ph.at.idx ?? '0') && plainKind(x.ph.at.type) === plainKind(ph.at.type)) ?? held.layout.find((x) => x.ph.at.idx && x.ph.at.idx === ph.at.idx) ?? held.layout.find((x) => x.ph.at.type && x.ph.at.type === ph.at.type);
      const kind = plainKind(inLayout?.ph.at.type ?? ph.at.type);
      return [inLayout?.sp, held.master.find((x) => plainKind(x.ph.at.type) === kind)?.sp].filter(Boolean);
    };

    // ---------- Words ----------
    function body(txBody, { ph, parents = [], look = {}, box = true, inset = [0, 0] }) {
      const styles = kid(master, 'p:txStyles');
      const kind = ph ? plainKind(ph.at.type) : null;
      const lists = [!ph && kid(show, 'p:defaultTextStyle'), kid(styles, kind === 'title' ? 'p:titleStyle' : kind === 'body' ? 'p:bodyStyle' : 'p:otherStyle'),
        ...[...parents].reverse().map((sp) => into(sp, 'p:txBody', 'a:lstStyle')), kid(txBody, 'a:lstStyle')].filter(Boolean);
      // A shape's own style goes before the colour everything starts with.
      const usual = new Set(ph ? [] : lists.slice(0, 2));
      const frames = [...[...parents].reverse().map((sp) => into(sp, 'p:txBody', 'a:bodyPr')), kid(txBody, 'a:bodyPr')].filter(Boolean);
      const frame = Object.assign({}, ...frames.map((f) => f.at));
      const fit = kid(frames.at(-1), 'a:normAutofit');
      const scale = num(fit?.at.fontScale, 100000) / 100000;
      const tighter = num(fit?.at.lnSpcReduction, 0) / 100000;
      const counts = {};
      const paragraphs = kids(txBody, 'a:p').map((p) => {
        const own_ = kid(p, 'a:pPr');
        const level = num(own_?.at.lvl, 0);
        const layers = [...lists.flatMap((l) => [kid(l, 'a:defPPr'), kid(l, `a:lvl${level + 1}pPr`)]), own_].filter(Boolean);
        const set = Object.assign({}, ...layers.map((l) => l.at));
        const last = (...names) => layers.map((l) => kid(l, ...names)).findLast(Boolean);
        const base = layers.map((l) => kid(l, 'a:defRPr')).filter(Boolean);
        const plain = new Set(lists.filter((l) => usual.has(l)).flatMap((l) => [kid(l, 'a:defPPr'), kid(l, `a:lvl${level + 1}pPr`)]).map((l) => kid(l, 'a:defRPr')));
        const runLook = (rPr) => {
          const all = [...base, rPr].filter(Boolean);
          const at = Object.assign({}, ...all.map((r) => r.at));
          const inked = all.findLast((r) => kid(r, 'a:solidFill', 'a:gradFill') && !(look.ink && plain.has(r)));
          const ink = inked ? colour(kid(inked, 'a:solidFill') ?? into(inked, 'a:gradFill', 'a:gsLst', 'a:gs'), theme.colours) : null;
          const face = all.map((r) => kid(r, 'a:latin')?.at.typeface).findLast(Boolean);
          return { at, ink, face, size: num(at.sz, 1800) / 100 * scale, symbol: kid(rPr, 'a:sym')?.at.typeface };
        };
        const css = (l) => [`font-size:${Math.round(l.size * 10) / 10}pt`, (l.ink ?? look.ink) && `color:${l.ink ?? look.ink}`, `font-family:${fontNamed(l.face, kind === 'title' ? theme.major : look.face)}`,
          (l.at.b === '1' || l.at.b === 'true' || (look.bold && l.at.b === undefined)) && 'font-weight:bold', (l.at.i === '1' || l.at.i === 'true') && 'font-style:italic',
          (l.at.u && l.at.u !== 'none') && 'text-decoration:underline', (l.at.strike && l.at.strike !== 'noStrike') && 'text-decoration:line-through',
          l.at.cap === 'all' && 'text-transform:uppercase', l.at.cap === 'small' && 'font-variant:small-caps'].filter(Boolean).join(';');
        let tallest = 0;
        const piece = (n) => {
          if (n.name === 'a:r' || n.name === 'a:fld') {
            const l = runLook(kid(n, 'a:rPr'));
            tallest = Math.max(tallest, l.size);
            const raw = words(kid(n, 'a:t'));
            const face = l.symbol && (raw.trim().length === 1 || /[\uf000-\uf0ff]/.test(raw)) ? l.symbol : l.face;
            const text = safe(symbols(raw, face)).replace(/\t/g, '<span class="tab">\t</span>');
            const raised = num(l.at.baseline, 0);
            const style = safe(css(raised ? { ...l, size: l.size * 0.66 } : l));
            return `<span style="${style}${raised ? `;vertical-align:${Math.round(raised / 100000 * l.size * 10) / 10}pt;line-height:0` : ''}">${text}</span>`;
          }
          if (n.name === 'a:br') return '<br>';
          if (n.name === 'mc:AlternateContent') return nodes(kid(n, 'mc:Choice') ?? kid(n, 'mc:Fallback')).map(piece).join('');
          if (/^a14:m$|^m:oMath/.test(n.name)) {
            const maths = n.name === 'a14:m' ? nodes(n) : [n];
            const l = runLook(deep(n, 'a:rPr'));
            tallest = Math.max(tallest, l.size);
            return `<span style="${safe(css({ ...l, at: {} }))}">${maths.map(mathml).join('')}</span>`;
          }
          return '';
        };
        const inner = nodes(p).map(piece).join('');
        const end = runLook(kid(p, 'a:endParaRPr') ?? kid(kid(p, 'a:r'), 'a:rPr'));
        const size = tallest || end.size;
        const bullet = last('a:buNone', 'a:buChar', 'a:buAutoNum', 'a:buBlip');
        for (const k of Object.keys(counts)) if (Number(k) > level) delete counts[k];
        let mark = '';
        if (inner && bullet && bullet.name !== 'a:buNone') {
          if (bullet.name === 'a:buAutoNum') {
            const was = counts[level];
            counts[level] = { type: bullet.at.type, n: was?.type === bullet.at.type ? was.n + 1 : num(bullet.at.startAt, 1) };
            mark = numbered(bullet.at.type, counts[level].n);
          } else { delete counts[level]; mark = bullet.name === 'a:buChar' ? symbols(bullet.at.char ?? '•', last('a:buFont')?.at.typeface) : '•'; }
        } else if (inner) delete counts[level];
        const [left, indent] = [pt(set.marL), pt(set.indent)];
        const markInk = colour(last('a:buClr'), theme.colours);
        const first = nodes(p).find((n) => n.name === 'a:r');
        const dotFace = last('a:buFont')?.at.typeface;
        const markLook = css({ ...runLook(kid(first, 'a:rPr')), ...(dotFace && bullet?.name === 'a:buChar' && !/symbol|dings/i.test(dotFace) ? { face: dotFace } : {}), at: bullet?.name === 'a:buAutoNum' ? { b: runLook(kid(first, 'a:rPr')).at.b } : {}, size: size * num(last('a:buSzPct')?.at.val, 100000) / 100000, ...(markInk ? { ink: markInk } : {}) });
        const gap = (node) => { const pct = num(kid(node, 'a:spcPct')?.at.val, null); return pct !== null ? size * 1.2 * pct / 100000 : num(kid(node, 'a:spcPts')?.at.val, 0) / 100; };
        const line = kid(last('a:lnSpc'), 'a:spcPts') ? `${num(kid(last('a:lnSpc'), 'a:spcPts').at.val, 1200) / 100}pt` : Math.round(1.2 * (num(kid(last('a:lnSpc'), 'a:spcPct')?.at.val, 100000) / 100000 - tighter) * 100) / 100;
        const style = [`margin:${Math.round(gap(last('a:spcBef')) * 10) / 10}pt 0 ${Math.round(gap(last('a:spcAft')) * 10) / 10}pt ${left}pt`, `text-indent:${indent}pt`, `line-height:${line}`, `font-size:${Math.round(size * 10) / 10}pt`,
          `text-align:${{ ctr: 'center', r: 'right', just: 'justify' }[set.algn] ?? 'left'}`].join(';');
        const dot = mark ? `<span class="mark" style="${safe(markLook)};min-width:${Math.max(0, -indent)}pt">${safe(mark)}${indent < 0 ? '' : ' '}</span>` : '';
        return `<p style="${safe(style)}">${dot}${inner || '<br>'}</p>`;
      }).join('');
      if (!box) return paragraphs;
      const pad = ['tIns', 'rIns', 'bIns', 'lIns'].map((k, i) => `${pt(frame[k] ?? (i % 2 ? 91440 : 45720)) + inset[i % 2]}pt`).join(' ');
      const turned = { vert: 'writing-mode:vertical-rl', vert270: 'writing-mode:vertical-rl;transform:rotate(180deg)' }[frame.vert] ?? '';
      return `<div class="words" style="padding:${pad};justify-content:${{ ctr: 'center', b: 'flex-end' }[frame.anchor] ?? 'flex-start'};${frame.wrap === 'none' ? `white-space:pre;align-items:${frame.anchorCtr === '1' ? 'center' : 'stretch'};` : ''}${turned}"><div>${paragraphs}</div></div>`;
    }

    // ---------- Shapes ----------
    const pictureIn = (from) => (blip) => {
      if (!blip) return null;
      const svg = deep(blip, 'asvg:svgBlip')?.at['r:embed'];
      const found = [svg, blip.at['r:embed']].map((id) => id && files.link(from, id)).find((to) => to && SHOWS.test(to) && files.at(to));
      return found ? encodeURI(found) : null;
    };
    const boxOf = (xfrm) => xfrm && kid(xfrm, 'a:off') && { x: num(kid(xfrm, 'a:off').at.x, 0), y: num(kid(xfrm, 'a:off').at.y, 0), w: num(kid(xfrm, 'a:ext')?.at.cx, 0), h: num(kid(xfrm, 'a:ext')?.at.cy, 0), turn: num(xfrm.at.rot, 0) / 60000, flipH: xfrm.at.flipH === '1', flipV: xfrm.at.flipV === '1' };
    const placed = (b, inner, turn = b.turn) => `<div class="at" style="left:${b.x}pt;top:${b.y}pt;width:${b.w}pt;height:${b.h}pt${turn ? `;transform:rotate(${turn}deg)` : ''}">${inner}</div>`;

    // `grid` turns a group's own units into points on the slide.
    const sized = (b, grid) => ({ ...b, x: pt((b.x - grid.x) * grid.sx) + grid.left, y: pt((b.y - grid.y) * grid.sy) + grid.top, w: pt(b.w * grid.sx), h: pt(b.h * grid.sy) });
    const PAGE = { x: 0, y: 0, sx: 1, sy: 1, left: 0, top: 0 };

    function lineOf(props, style) {
      const ln = kid(props, 'a:ln');
      if (kid(ln, 'a:noFill')) return null;
      const byStyle = kid(style, 'a:lnRef');
      const own_ = colour(byStyle, theme.colours);
      const ink = colour(kid(ln, 'a:solidFill'), theme.colours, own_) ?? (Number(byStyle?.at.idx) ? own_ : null);
      if (!ink) return null;
      const end = (n) => { const t = kid(ln, n)?.at.type; return t && t !== 'none'; };
      return { ink, wide: Math.max(0.5, pt(ln?.at.w ?? 9525)), dash: kid(ln, 'a:prstDash')?.at.val, head: end('a:headEnd'), tail: end('a:tailEnd') };
    }

    let marks = 0;
    function outlined(b, path, fill, line) {
      const [sx, sy] = [b.flipH ? -1 : 1, b.flipV ? -1 : 1];
      const id = `tip${part.replace(/\W/g, '')}${marks += 1}`;
      const dash = { dash: '4 3', sysDash: '3 1', sysDot: '1 1', dot: '1 3', lgDash: '8 3', dashDot: '4 3 1 3', lgDashDot: '8 3 1 3' }[line?.dash];
      const wide = line?.wide ?? 1;
      const stops = /gradient/.test(fill || '') ? fill.match(/#[\da-f]{6,8}/gi) : [fill];
      const gradient = stops[Math.floor(stops.length / 2)];
      const tip = line && (line.head || line.tail) ? `<defs><marker id="${id}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="${Math.max(3, 8 / Math.max(1, wide))}" markerHeight="${Math.max(3, 8 / Math.max(1, wide))}" orient="auto-start-reverse"><path d="M0 0L8 4L0 8Z" fill="${line.ink}"/></marker></defs>` : '';
      return `<svg class="shape" width="${Math.max(b.w, 1)}pt" height="${Math.max(b.h, 1)}pt" viewBox="0 0 ${Math.max(b.w, 1)} ${Math.max(b.h, 1)}">${tip}<path d="${path}" transform="translate(${sx < 0 ? b.w : 0} ${sy < 0 ? b.h : 0}) scale(${sx} ${sy})" fill="${gradient && gradient !== 'none' ? gradient : 'none'}"${line ? ` stroke="${line.ink}" stroke-width="${wide}"${dash ? ` stroke-dasharray="${dash.split(' ').map((d) => d * wide).join(' ')}"` : ''}${line.head ? ` marker-start="url(#${id})"` : ''}${line.tail ? ` marker-end="url(#${id})"` : ''}` : ''}/></svg>`;
    }

    function shape(node, from, grid, groupFill) {
      const n = node.name.startsWith('dsp:') ? 'dsp:' : 'p:';
      const ph = deep(nodes(node)[0], 'p:ph');
      const parents = above(ph);
      const props = kid(node, `${n}spPr`);
      const allProps = [props, ...parents.map((sp) => kid(sp, 'p:spPr'))];
      const found = allProps.map((p) => boxOf(kid(p, 'a:xfrm'))).find(Boolean);
      if (!found) return '';
      const b = sized(found, grid);
      const style = kid(node, `${n}style`);
      const byStyle = kid(style, 'a:fillRef');
      let fill = allProps.map((p) => (kid(p, 'a:grpFill') ? groupFill : fillOf(p, theme.colours, null, pictureIn(from)))).find((f) => f !== null && f !== undefined);
      if (fill === undefined && Number(byStyle?.at.idx)) fill = colour(byStyle, theme.colours);
      const line = lineOf(props, style) ?? (kid(props, 'a:ln') ? null : allProps.slice(1).map((p) => lineOf(p, null)).find(Boolean) ?? null);
      const shaped = outline(props, b.w, b.h, pt);
      const back = shaped ? outlined(b, shaped.path, shaped.open ? null : fill, line)
        : (fill && fill !== 'none') || line ? `<div class="shape" style="${safe(`${fill && fill !== 'none' ? `background:${fill};` : ''}${line ? `outline:${line.wide}pt ${/dot/i.test(line.dash || '') ? 'dotted' : line.dash && line.dash !== 'solid' ? 'dashed' : 'solid'} ${line.ink};outline-offset:-${line.wide / 2}pt` : ''}`)}"></div>` : '';
      const txBody = kid(node, `${n}txBody`);
      const fontRef = kid(style, 'a:fontRef');
      const inner = txBody && (words(txBody).trim() || deep(txBody, 'a14:m')) ? body(txBody, { ph, parents, inset: ({ ellipse: [b.h * 0.146, b.w * 0.146], diamond: [b.h / 4, b.w / 4], flowChartDecision: [b.h / 4, b.w / 4] })[kid(props, 'a:prstGeom')?.at.prst], look: { ink: colour(fontRef, theme.colours) ?? theme.colours.tx1, face: fontRef?.at.idx === 'major' ? theme.major : theme.minor } }) : '';
      return back || inner ? placed(b, back + inner) : '';
    }

    function picture(node, from, grid) {
      const ph = deep(nodes(node)[0], 'p:ph');
      const found = [kid(node, 'p:spPr'), ...above(ph).map((sp) => kid(sp, 'p:spPr'))].map((p) => boxOf(kid(p, 'a:xfrm'))).find(Boolean);
      if (!found) return '';
      const b = sized(found, grid);
      const fill = kid(node, 'p:blipFill');
      const src = pictureIn(from)(kid(fill, 'a:blip'));
      if (!src) { lost += 1; return placed(b, '<div class="shape gone"></div>'); }
      const cut = Object.fromEntries(['l', 't', 'r', 'b'].map((k) => [k, num(kid(fill, 'a:srcRect')?.at[k], 0) / 100000]));
      const [w, h] = [b.w / Math.max(0.01, 1 - cut.l - cut.r), b.h / Math.max(0.01, 1 - cut.t - cut.b)];
      const line = lineOf(kid(node, 'p:spPr'), kid(node, 'p:style'));
      return placed(b, `<div class="shape cut" style="${line ? `outline:${line.wide}pt solid ${line.ink};` : ''}${b.flipH || b.flipV ? `transform:scale(${b.flipH ? -1 : 1},${b.flipV ? -1 : 1})` : ''}"><img src="${safe(src)}" style="width:${w}pt;height:${h}pt;left:${-cut.l * w}pt;top:${-cut.t * h}pt"></div>`);
    }

    function table(tbl, b, from) {
      const look = kid(tbl, 'a:tblPr');
      const id = words(kid(look, 'a:tableStyleId'));
      const bare = /2D5ABB26|^$/i.test(id);
      const grid = /5940675A/i.test(id);
      const c = theme.colours;
      const columns = kids(kid(tbl, 'a:tblGrid'), 'a:gridCol').map((g) => pt(g.at.w));
      const rows = kids(tbl, 'a:tr').map((tr, i) => {
        const head = look?.at.firstRow === '1' && i === 0 && !bare && !grid;
        const band = look?.at.bandRow === '1' && !bare && !grid && (i - (look?.at.firstRow === '1' ? 1 : 0)) % 2 === 0;
        return `<tr style="height:${pt(tr.at.h)}pt">${kids(tr, 'a:tc').map((tc) => {
          if (tc.at.hMerge === '1' || tc.at.vMerge === '1') return '';
          const pr = kid(tc, 'a:tcPr');
          const fill = fillOf(pr, c, null) ?? (head ? c.accent1 : band ? `color-mix(in srgb, ${c.accent1} 25%, white)` : !bare && !grid && look ? `color-mix(in srgb, ${c.accent1} 10%, white)` : null);
          const edges = [['a:lnL', 'left'], ['a:lnR', 'right'], ['a:lnT', 'top'], ['a:lnB', 'bottom']].map(([k, side]) => {
            const ln = kid(pr, k);
            const ink = ln && !kid(ln, 'a:noFill') && colour(kid(ln, 'a:solidFill'), c);
            return ink ? `border-${side}:${Math.max(0.5, pt(ln.at.w ?? 12700))}pt solid ${ink}` : ln ? `border-${side}:none` : grid ? `border-${side}:1pt solid ${c.tx1}` : !bare ? `border-${side}:1pt solid ${c.bg1}` : '';
          }).filter(Boolean).join(';');
          const pad = [pr?.at.marT ?? 45720, pr?.at.marR ?? 91440, pr?.at.marB ?? 45720, pr?.at.marL ?? 91440].map((v) => `${pt(v)}pt`).join(' ');
          const text = body(kid(tc, 'a:txBody'), { box: false, look: { ink: head ? c.bg1 : c.tx1, face: theme.minor, bold: head } });
          return `<td${tc.at.gridSpan ? ` colspan="${num(tc.at.gridSpan, 1)}"` : ''}${tc.at.rowSpan ? ` rowspan="${num(tc.at.rowSpan, 1)}"` : ''} style="${safe(`${fill && fill !== 'none' ? `background:${fill};` : ''}${edges};padding:${pad};vertical-align:${{ ctr: 'middle', b: 'bottom' }[pr?.at.anchor] ?? 'top'}`)}">${text}</td>`;
        }).join('')}</tr>`;
      }).join('');
      return placed(b, `<table style="width:${columns.reduce((a, v) => a + v, 0)}pt"><colgroup>${columns.map((w) => `<col style="width:${w}pt">`).join('')}</colgroup>${rows}</table>`, 0);
    }

    function frame(node, from, grid) {
      const found = boxOf(kid(node, 'p:xfrm'));
      if (!found) return '';
      const b = sized(found, grid);
      const data = into(node, 'a:graphic', 'a:graphicData');
      const tbl = kid(data, 'a:tbl');
      if (tbl) return table(tbl, b, from);
      // A diagram is kept a second time as ordinary shapes.
      if (/diagram$/.test(data?.at.uri ?? '')) {
        const ids = kid(data, 'dgm:relIds')?.at;
        const number = /(\d+)\.xml$/.exec(files.link(from, ids?.['r:dm']) ?? '')?.[1];
        const drawing = files.links(from).filter((l) => l.type === 'diagramDrawing').find((l, _, all) => all.length === 1 || l.to.endsWith(`drawing${number}.xml`))?.to;
        const tree = kid(files.read(drawing), 'dsp:spTree');
        if (tree) return drawAll(tree, drawing, { x: 0, y: 0, sx: 1, sy: 1, left: b.x, top: b.y });
      }
      const chart = files.read(files.link(from, kid(data, 'c:chart')?.at['r:id']));
      const plot = chart && chartPicture(chart, b.w, b.h, theme.colours);
      if (plot) return placed(b, plot);
      // An equation or a sheet from another program comes with a picture of itself.
      const inside = deep(data, 'p:pic');
      const src = pictureIn(from)(into(inside, 'p:blipFill', 'a:blip'));
      if (src) return placed(b, `<div class="shape cut"><img src="${safe(src)}" style="width:${b.w}pt;height:${b.h}pt"></div>`);
      lost += 1;
      return placed(b, '<div class="shape gone"></div>');
    }

    function group(node, from, grid) {
      const props = kid(node, 'p:grpSpPr');
      const xfrm = kid(props, 'a:xfrm');
      const found = boxOf(xfrm);
      if (!found) return drawAll(node, from, grid);
      const b = sized(found, grid);
      const [off, ext] = [kid(xfrm, 'a:chOff')?.at, kid(xfrm, 'a:chExt')?.at];
      const inner = { x: num(off?.x, found.x), y: num(off?.y, found.y), sx: num(ext?.cx, 0) ? found.w * grid.sx / ext.cx : grid.sx, sy: num(ext?.cy, 0) ? found.h * grid.sy / ext.cy : grid.sy, left: 0, top: 0 };
      return placed(b, drawAll(node, from, inner, fillOf(props, theme.colours, null, pictureIn(from))));
    }

    function drawAll(tree, from, grid, groupFill, skipHeld = false) {
      return kids(tree, ...TREE).map((node) => {
        if (nodes(node)[0] && deep(node, 'p:cNvPr', 'dsp:cNvPr')?.at.hidden === '1') return '';
        if (skipHeld && deep(nodes(node)[0], 'p:ph')) return '';
        if (node.name === 'mc:AlternateContent') {
          const [choice, other] = [kid(node, 'mc:Choice'), kid(node, 'mc:Fallback')];
          // The newer form is better where it is words with maths in them. Otherwise it may be something nothing here can draw.
          return drawAll(deep(choice, 'a14:m') || !other || deep(choice, 'p:pic') ? choice : other, from, grid, groupFill);
        }
        if (node.name === 'p:pic') return picture(node, from, grid);
        if (node.name === 'p:grpSp') return group(node, from, grid);
        if (node.name === 'p:graphicFrame') return frame(node, from, grid);
        return shape(node, from, grid, groupFill);
      }).join('');
    }

    const behind = [[own, part], [layout, layoutPart], [master, masterPart]].map(([tree, from]) => {
      const bg = into(tree, 'p:cSld', 'p:bg');
      const ref = kid(bg, 'p:bgRef');
      return bg && (fillOf(kid(bg, 'p:bgPr'), theme.colours, null, pictureIn(from)) ?? (ref && colour(ref, theme.colours)));
    }).find(Boolean) ?? theme.colours.bg1 ?? '#ffffff';
    const tree = (x) => into(x, 'p:cSld', 'p:spTree');
    const withMaster = own.at.showMasterSp !== '0';
    return `<section style="${safe(`background:${behind}`)}">${withMaster && layout?.at.showMasterSp !== '0' ? drawAll(tree(master), masterPart, PAGE, null, true) : ''}${withMaster ? drawAll(tree(layout), layoutPart, PAGE, null, true) : ''}${drawAll(tree(own), part, PAGE)}</section>`;
  }

  const parts = kids(kid(show, 'p:sldIdLst'), 'p:sldId').map((s) => files.link(MAIN, s.at['r:id'])).filter((p) => files.read(p));
  const shown = parts.filter((p) => files.read(p).at.show !== '0');
  const pages = (shown.length ? shown : parts).map(slide);
  if (!pages.length) throw new Error('There are no slides in it.');
  const css = `@page { size: ${width}pt ${height}pt; margin: 0 }
${FONTS}
* { box-sizing: border-box } html, body { margin: 0; -webkit-print-color-adjust: exact }
section { position: relative; width: ${width}pt; height: ${height}pt; overflow: hidden; break-after: page; break-inside: avoid }
section:last-child { break-after: auto }
.at { position: absolute } .shape { position: absolute; inset: 0; overflow: visible } .cut { overflow: hidden } .cut img { position: absolute; max-width: none }
.gone { border: 1pt dashed #999 }
.words { position: absolute; inset: 0; display: flex; flex-direction: column } .words > div { flex: none; width: 100% }
p { margin: 0; white-space: pre-wrap; overflow-wrap: break-word } .mark { display: inline-block; text-indent: 0 } .tab { tab-size: 72pt }
table { border-collapse: collapse; table-layout: fixed } math { font-size: 1em }`;
  return { html: `<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src file: 'self'; style-src 'unsafe-inline'; font-src 'none'"><style>${css}</style></head><body>${pages.join('\n')}</body></html>`, lost, pages: pages.length };
}

module.exports = { slidesPage, numbered };
