// The outlines of PowerPoint's shapes, as SVG paths in a box w by h.
const { nodes, kid, kids, into } = require('./xml.cjs');

const poly = (...points) => `M${points.map((p) => p.join(' ')).join('L')}Z`;
const SHAPES = {
  ellipse: (w, h) => `M0 ${h / 2}A${w / 2} ${h / 2} 0 1 1 ${w} ${h / 2}A${w / 2} ${h / 2} 0 1 1 0 ${h / 2}Z`,
  roundRect: (w, h, a = 16667) => { const r = Math.min(w, h) * a / 100000; return `M${r} 0H${w - r}A${r} ${r} 0 0 1 ${w} ${r}V${h - r}A${r} ${r} 0 0 1 ${w - r} ${h}H${r}A${r} ${r} 0 0 1 0 ${h - r}V${r}A${r} ${r} 0 0 1 ${r} 0Z`; },
  triangle: (w, h, a = 50000) => poly([w * a / 100000, 0], [w, h], [0, h]),
  rtTriangle: (w, h) => poly([0, 0], [w, h], [0, h]),
  diamond: (w, h) => poly([w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]),
  parallelogram: (w, h, a = 25000) => { const d = Math.min(w, h) * a / 100000; return poly([d, 0], [w, 0], [w - d, h], [0, h]); },
  trapezoid: (w, h, a = 25000) => { const d = Math.min(w, h) * a / 100000; return poly([d, 0], [w - d, 0], [w, h], [0, h]); },
  hexagon: (w, h, a = 25000) => { const d = Math.min(w, h) * a / 100000; return poly([d, 0], [w - d, 0], [w, h / 2], [w - d, h], [d, h], [0, h / 2]); },
  pentagon: (w, h) => poly([w / 2, 0], [w, h * 0.38], [w * 0.81, h], [w * 0.19, h], [0, h * 0.38]),
  homePlate: (w, h, a = 50000) => { const d = Math.min(w, h) * a / 100000; return poly([0, 0], [w - d, 0], [w, h / 2], [w - d, h], [0, h]); },
  chevron: (w, h, a = 50000) => { const d = Math.min(w, h) * a / 100000; return poly([0, 0], [w - d, 0], [w, h / 2], [w - d, h], [0, h], [d, h / 2]); },
  rightArrow: (w, h, a = 50000, b = 50000) => { const [t, d] = [h * (1 - a / 100000) / 2, Math.min(w, h) * b / 100000]; return poly([0, t], [w - d, t], [w - d, 0], [w, h / 2], [w - d, h], [w - d, h - t], [0, h - t]); },
  leftArrow: (w, h, a = 50000, b = 50000) => { const [t, d] = [h * (1 - a / 100000) / 2, Math.min(w, h) * b / 100000]; return poly([w, t], [d, t], [d, 0], [0, h / 2], [d, h], [d, h - t], [w, h - t]); },
  downArrow: (w, h, a = 50000, b = 50000) => { const [t, d] = [w * (1 - a / 100000) / 2, Math.min(w, h) * b / 100000]; return poly([t, 0], [w - t, 0], [w - t, h - d], [w, h - d], [w / 2, h], [0, h - d], [t, h - d]); },
  upArrow: (w, h, a = 50000, b = 50000) => { const [t, d] = [w * (1 - a / 100000) / 2, Math.min(w, h) * b / 100000]; return poly([t, h], [w - t, h], [w - t, d], [w, d], [w / 2, 0], [0, d], [t, d]); },
  leftRightArrow: (w, h, a = 50000, b = 50000) => { const [t, d] = [h * (1 - a / 100000) / 2, Math.min(w / 2, Math.min(w, h) * b / 100000)]; return poly([0, h / 2], [d, 0], [d, t], [w - d, t], [w - d, 0], [w, h / 2], [w - d, h], [w - d, h - t], [d, h - t], [d, h]); },
  can: (w, h) => { const r = h * 0.12; return `M0 ${r}A${w / 2} ${r} 0 1 1 ${w} ${r}V${h - r}A${w / 2} ${r} 0 1 1 0 ${h - r}ZM0 ${r}A${w / 2} ${r} 0 1 0 ${w} ${r}`; },
  plus: (w, h, a = 25000) => { const d = Math.min(w, h) * a / 100000; return poly([d, 0], [w - d, 0], [w - d, d], [w, d], [w, h - d], [w - d, h - d], [w - d, h], [d, h], [d, h - d], [0, h - d], [0, d], [d, d]); },
};
SHAPES.flowChartDecision = SHAPES.diamond;
SHAPES.flowChartConnector = SHAPES.ellipse;
SHAPES.flowChartTerminator = (w, h) => SHAPES.roundRect(w, h, 50000);
SHAPES.flowChartAlternateProcess = SHAPES.roundRect;
SHAPES.flowChartInputOutput = SHAPES.parallelogram;

// Shapes that are only a line, so they are never filled.
const LINES = {
  line: (w, h) => `M0 0L${w} ${h}`,
  bentConnector2: (w, h) => `M0 0H${w}V${h}`,
  bentConnector3: (w, h, a = 50000) => { const x = w * a / 100000; return `M0 0H${x}V${h}H${w}`; },
  curvedConnector3: (w, h) => `M0 0C${w / 2} 0 ${w / 2} ${h} ${w} ${h}`,
  curvedConnector2: (w, h) => `M0 0C${w / 2} 0 ${w} ${h / 2} ${w} ${h}`,
  leftBracket: (w, h) => `M${w} 0Q0 0 0 ${Math.min(w, h / 2)}V${h - Math.min(w, h / 2)}Q0 ${h} ${w} ${h}`,
  rightBracket: (w, h) => `M0 0Q${w} 0 ${w} ${Math.min(w, h / 2)}V${h - Math.min(w, h / 2)}Q${w} ${h} 0 ${h}`,
  leftBrace: (w, h) => { const [m, r] = [w / 2, Math.min(w / 2, h / 4)]; return `M${w} 0Q${m} 0 ${m} ${r}V${h / 2 - r}Q${m} ${h / 2} 0 ${h / 2}Q${m} ${h / 2} ${m} ${h / 2 + r}V${h - r}Q${m} ${h} ${w} ${h}`; },
  rightBrace: (w, h) => { const [m, r] = [w / 2, Math.min(w / 2, h / 4)]; return `M0 0Q${m} 0 ${m} ${r}V${h / 2 - r}Q${m} ${h / 2} ${w} ${h / 2}Q${m} ${h / 2} ${m} ${h / 2 + r}V${h - r}Q${m} ${h} 0 ${h}`; },
  bracketPair: (w, h) => { const r = Math.min(w, h) / 6; return `M${r} 0Q0 0 0 ${r}V${h - r}Q0 ${h} ${r} ${h}M${w - r} 0Q${w} 0 ${w} ${r}V${h - r}Q${w} ${h} ${w - r} ${h}`; },
};
LINES.straightConnector1 = LINES.line;

// An outline drawn by hand. Its points are in units of their own, unless it says none.
function drawn(geometry, w, h, pt) {
  return kids(kid(geometry, 'a:pathLst'), 'a:path').map((p) => {
    const [sx, sy] = [Number(p.at.w) ? w / p.at.w : pt(1e6) / 1e6, Number(p.at.h) ? h / p.at.h : pt(1e6) / 1e6];
    let now = [0, 0];
    const points = (node) => kids(node, 'a:pt').map((q) => [(Number(q.at.x) || 0) * sx, (Number(q.at.y) || 0) * sy]);
    return nodes(p).map((step) => {
      const ps = points(step);
      if (ps.length) now = ps.at(-1);
      const list = ps.map((q) => q.map((v) => Math.round(v * 100) / 100).join(' ')).join(' ');
      if (step.name === 'a:moveTo') return `M${list}`;
      if (step.name === 'a:lnTo') return `L${list}`;
      if (step.name === 'a:cubicBezTo') return ps.length === 3 ? `C${list}` : '';
      if (step.name === 'a:quadBezTo') return ps.length === 2 ? `Q${list}` : '';
      if (step.name === 'a:close') return 'Z';
      if (step.name !== 'a:arcTo') return '';
      const [rx, ry] = [(Number(step.at.wR) || 0) * sx, (Number(step.at.hR) || 0) * sy];
      const [from, by] = [step.at.stAng, step.at.swAng].map((v) => (Number(v) || 0) / 60000 * Math.PI / 180);
      const whole = Math.abs(by) >= 2 * Math.PI - 1e-6 ? Math.sign(by) * (2 * Math.PI - 1e-3) : by;
      const middle = [now[0] - rx * Math.cos(from), now[1] - ry * Math.sin(from)];
      now = [middle[0] + rx * Math.cos(from + whole), middle[1] + ry * Math.sin(from + whole)];
      return `A${rx} ${ry} 0 ${Math.abs(whole) > Math.PI ? 1 : 0} ${whole > 0 ? 1 : 0} ${now.join(' ')}`;
    }).join('');
  }).join('');
}

// { path, open } for a shape's properties, or null for a plain box.
function outline(props, w, h, pt) {
  const own = kid(props, 'a:custGeom');
  if (own) { const path = drawn(own, w, h, pt); return path && !/NaN/.test(path) ? { path, open: false } : null; }
  const preset = kid(props, 'a:prstGeom');
  const name = preset?.at.prst;
  const sizes = kids(into(preset, 'a:avLst'), 'a:gd').map((g) => Number(/^val (-?\d+)$/.exec(g.at.fmla)?.[1])).map((v) => (Number.isFinite(v) ? v : undefined));
  if (LINES[name]) return { path: LINES[name](w, h, ...sizes), open: true };
  return SHAPES[name] ? { path: SHAPES[name](w, h, ...sizes), open: false } : null;
}

module.exports = { outline };
