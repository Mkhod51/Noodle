// Draws the charts in PowerPoint and Word files from the numbers the file keeps for them: bars, lines, points and pies.
const { kid, kids, into, walk, words, safe } = require('./xml.cjs');
const { colour } = require('./draw.cjs');

const KINDS = { 'c:barChart': 'bar', 'c:bar3DChart': 'bar', 'c:lineChart': 'line', 'c:line3DChart': 'line', 'c:areaChart': 'area', 'c:scatterChart': 'scatter', 'c:pieChart': 'pie', 'c:pie3DChart': 'pie', 'c:doughnutChart': 'pie' };

// The values of a series, in their places. Empty cells are left out of the file.
function points(node) {
  const cache = node && [...walk(node)].find((n) => /Cache$|Lit$/.test(n.name));
  const out = [];
  for (const p of kids(cache, 'c:pt')) out[Number(p.at.idx)] = words(kid(p, 'c:v'));
  return Array.from(out, (v) => v ?? '');
}

// Steps of 1, 2 or 5 that take in every value.
function scale(values, zero) {
  const all = values.filter(Number.isFinite);
  let [low, high] = [Math.min(...all, ...(zero ? [0] : [])), Math.max(...all, ...(zero ? [0] : []))];
  if (low === high) high = low + 1;
  const rough = (high - low) / 6;
  const ten = 10 ** Math.floor(Math.log10(rough));
  const step = ten * [1, 2, 5, 10].find((m) => m * ten >= rough);
  [low, high] = [Math.floor(low / step + 1e-9) * step, Math.ceil(high / step - 1e-9) * step];
  const ticks = [];
  for (let v = low; v <= high + step / 2; v += step) ticks.push(Number(v.toPrecision(10)));
  return { low, high, ticks };
}

// An SVG w by h points, or null when it is a kind nothing here can draw.
function chartPicture(chart, w, h, theme) {
  const root = kid(chart, 'c:chart');
  const area = kid(root, 'c:plotArea');
  const plots = (area?.kids ?? []).filter((k) => KINDS[k.name]);
  if (!plots.length || (area.kids ?? []).some((k) => /Chart$/.test(k.name || '') && !KINDS[k.name])) return null;
  const series = plots.flatMap((plot) => kids(plot, 'c:ser').map((ser) => ({
    kind: KINDS[plot.name], across: kid(plot, 'c:barDir')?.at.val === 'bar', stacked: /tacked/.test(kid(plot, 'c:grouping')?.at.val ?? ''), joined: !/^(?:lineMarker)$/.test(kid(plot, 'c:scatterStyle')?.at.val ?? '') || !kid(into(ser, 'c:spPr', 'a:ln'), 'a:noFill'),
    name: points(kid(ser, 'c:tx'))[0] ?? '', cats: points(kid(ser, 'c:cat') ?? kid(ser, 'c:xVal')), values: points(kid(ser, 'c:val') ?? kid(ser, 'c:yVal')).map((v) => (v === '' ? NaN : Number(v))),
    own: colour(kid(kid(ser, 'c:spPr'), 'a:solidFill') ?? into(ser, 'c:spPr', 'a:ln', 'a:solidFill'), theme), slices: kids(ser, 'c:dPt').map((p) => [Number(kid(p, 'c:idx')?.at.val), colour(into(p, 'c:spPr', 'a:solidFill'), theme)]),
  })));
  if (!series.length || !series.some((s) => s.values.some(Number.isFinite))) return null;
  const shade = (i) => theme[`accent${i % 6 + 1}`] ?? '#4472c4';
  const size = Math.max(7, Math.min(12, h / 22));
  const r = (v) => Math.round(v * 100) / 100;
  const out = [];
  const text = (x, y, s, { at = 'middle', bold = false, turn = 0, big = 1 } = {}) => out.push(`<text x="${r(x)}" y="${r(y)}" font-size="${r(size * big)}" text-anchor="${at}"${bold ? ' font-weight="bold"' : ''}${turn ? ` transform="rotate(${turn} ${r(x)} ${r(y)})"` : ''}>${safe(s)}</text>`);
  const line = (x1, y1, x2, y2, ink) => out.push(`<path d="M${r(x1)} ${r(y1)}L${r(x2)} ${r(y2)}" stroke="${ink}" stroke-width="0.75"/>`);
  const titled = (node) => [...(node ? walk(node) : [])].filter((n) => n.name === 'a:t').map(words).join('');
  const box = { l: size, t: size, r: w - size, b: h - size };

  const title = titled(kid(root, 'c:title')) || (kid(root, 'c:title') && series.length === 1 ? series[0].name : '');
  if (title) { text(w / 2, box.t + size * 1.2, title, { bold: true, big: 1.3 }); box.t += size * 2.4; }
  const pie = series[0].kind === 'pie';
  const keys = pie ? series[0].cats.map((c, i) => [c, series[0].slices.find(([k]) => k === i)?.[1] ?? shade(i)]) : series.map((s, i) => [s.name, s.own ?? shade(i)]);
  if ((kid(root, 'c:legend') || pie) && keys.some(([k]) => k)) {
    const wide = keys.map(([k]) => k.length * size * 0.55 + size * 2.5);
    const total = wide.reduce((a, b) => a + b, 0);
    if (total < w) { let x = (w - total) / 2; keys.forEach(([k, ink], i) => { out.push(`<rect x="${r(x)}" y="${r(box.b - size * 0.8)}" width="${r(size * 0.8)}" height="${r(size * 0.8)}" fill="${ink}"/>`); text(x + size * 1.2, box.b, k, { at: 'start' }); x += wide[i]; }); box.b -= size * 2; }
    else { const across = Math.min(w * 0.35, Math.max(...wide)); keys.forEach(([k, ink], i) => { const y = box.t + size * 1.5 * (i + 1); out.push(`<rect x="${r(box.r - across)}" y="${r(y - size * 0.8)}" width="${r(size * 0.8)}" height="${r(size * 0.8)}" fill="${ink}"/>`); text(box.r - across + size * 1.2, y, k, { at: 'start' }); }); box.r -= across + size; }
  }

  if (pie) {
    const { values } = series[0];
    const total = values.filter((v) => v > 0).reduce((a, b) => a + b, 0) || 1;
    const [cx, cy, R] = [(box.l + box.r) / 2, (box.t + box.b) / 2, Math.min(box.r - box.l, box.b - box.t) / 2];
    let from = -Math.PI / 2;
    values.forEach((v, i) => {
      if (!(v > 0)) return;
      const to = from + Math.min(v / total, 0.99999) * 2 * Math.PI;
      const p = (a, k = R) => `${r(cx + k * Math.cos(a))} ${r(cy + k * Math.sin(a))}`;
      out.push(`<path d="M${r(cx)} ${r(cy)}L${p(from)}A${r(R)} ${r(R)} 0 ${to - from > Math.PI ? 1 : 0} 1 ${p(to)}Z" fill="${keys[i]?.[1] ?? shade(i)}" stroke="#fff" stroke-width="1"/>`);
      const middle = (from + to) / 2;
      if (v / total > 0.04) text(cx + R * 0.65 * Math.cos(middle), cy + R * 0.65 * Math.sin(middle) + size / 3, `${Math.round(v / total * 1000) / 10}%`);
      from = to;
    });
  } else {
    const across = series.some((s) => s.across);
    const scatter = series[0].kind === 'scatter';
    const axes = kids(area, 'c:catAx', 'c:valAx', 'c:dateAx');
    const [low, side] = [titled(kid(axes[0], 'c:title')), titled(kid(axes.find((a) => a !== axes[0] && a.name === 'c:valAx'), 'c:title'))];
    const [under, beside] = across ? [side, low] : [low, side];
    if (under) { text((box.l + box.r) / 2, box.b, under); box.b -= size * 1.8; }
    if (beside) { text(box.l + size * 0.8, (box.t + box.b) / 2, beside, { turn: -90 }); box.l += size * 1.8; }
    const count = Math.max(...series.map((s) => Math.max(s.values.length, s.cats.length)));
    const stacked = series.some((s) => s.stacked);
    const sums = (sign) => Array.from({ length: count }, (_, k) => series.reduce((a, s) => a + (s.values[k] * sign > 0 ? s.values[k] : 0), 0));
    const y = scale(stacked ? [...sums(1), ...sums(-1)] : series.flatMap((s) => s.values), series.some((s) => ['bar', 'area'].includes(s.kind)) || Math.min(...series.flatMap((s) => s.values).filter(Number.isFinite)) >= 0);
    const xs = scatter ? scale(series.flatMap((s) => s.cats.map(Number)), false) : null;
    const cats = series.find((s) => s.cats.length)?.cats ?? Array.from({ length: count }, (_, i) => `${i + 1}`);
    box.l += size * 0.6 * Math.max(...(across ? cats.map((c) => Math.min(20, c.length)) : y.ticks.map((t) => `${t}`.length)));
    box.b -= size * 1.5;
    const [W, H] = [box.r - box.l, box.b - box.t];
    const up = (v) => (across ? box.l + (v - y.low) / (y.high - y.low) * W : box.b - (v - y.low) / (y.high - y.low) * H);
    for (const t of y.ticks) { if (across) { line(up(t), box.t, up(t), box.b, '#d0d0d0'); text(up(t), box.b + size * 1.3, `${t}`); } else { line(box.l, up(t), box.r, up(t), '#d0d0d0'); text(box.l - size * 0.4, up(t) + size / 3, `${t}`, { at: 'end' }); } }
    const step = (across ? H : W) / count;
    const at = (s, k) => (scatter ? box.l + (Number(s.cats[k]) - xs.low) / (xs.high - xs.low) * W : box.l + step * (k + 0.5));
    if (xs) for (const t of xs.ticks) text(box.l + (t - xs.low) / (xs.high - xs.low) * W, box.b + size * 1.3, `${t}`);
    else { const skip = Math.max(1, across ? 1 : Math.ceil(Math.max(...cats.map((c) => c.length)) * size * 0.55 / step)); cats.forEach((c, k) => { if (k % skip) return; if (across) text(box.l - size * 0.4, box.b - step * (k + 0.5) + size / 3, c.slice(0, 20), { at: 'end' }); else text(box.l + step * (k + 0.5), box.b + size * 1.3, c); }); }
    const bars = series.filter((s) => s.kind === 'bar');
    const [pos, neg] = [Array(count).fill(0), Array(count).fill(0)];
    series.forEach((s, i) => {
      const ink = s.own ?? shade(i);
      if (s.kind === 'bar') {
        const thick = step * 0.7 / (s.stacked ? 1 : bars.length);
        s.values.forEach((v, k) => {
          if (!Number.isFinite(v)) return;
          const from = s.stacked ? (v < 0 ? neg : pos)[k] : 0;
          if (s.stacked) (v < 0 ? neg : pos)[k] += v;
          const [a, b] = [up(from), up(from + v)].sort((p, q) => p - q);
          const start = step * k + step * 0.15 + (s.stacked ? 0 : bars.indexOf(s) * thick);
          out.push(across ? `<rect x="${r(a)}" y="${r(box.b - start - thick)}" width="${r(b - a)}" height="${r(thick)}" fill="${ink}"/>` : `<rect x="${r(box.l + start)}" y="${r(a)}" width="${r(thick)}" height="${r(b - a)}" fill="${ink}"/>`);
        });
        return;
      }
      const ps = s.values.map((v, k) => [at(s, k), up(v)]).filter((p) => p.every(Number.isFinite)).map((p) => p.map(r));
      if (!ps.length) return;
      if (s.kind === 'area') out.push(`<path d="M${ps[0][0]} ${r(up(0))}L${ps.map((p) => p.join(' ')).join('L')}L${ps.at(-1)[0]} ${r(up(0))}Z" fill="${ink}" fill-opacity="0.5"/>`);
      else {
        if (s.joined) out.push(`<path d="M${ps.map((p) => p.join(' ')).join('L')}" fill="none" stroke="${ink}" stroke-width="1.75"/>`);
        if (ps.length <= 60) for (const p of ps) out.push(`<circle cx="${p[0]}" cy="${p[1]}" r="2.25" fill="${ink}"/>`);
      }
    });
    line(box.l, across ? box.t : up(Math.max(y.low, Math.min(y.high, 0))), across ? box.l : box.r, across ? box.b : up(Math.max(y.low, Math.min(y.high, 0))), '#808080');
  }
  return `<svg class="shape" width="${w}pt" height="${h}pt" viewBox="0 0 ${w} ${h}" font-family="'Helvetica Neue', Arial, sans-serif" fill="#333">${out.join('')}</svg>`;
}

module.exports = { chartPicture };
