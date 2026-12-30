// Noodle's own drawing: three strands side by side, as in the logo. It shows progress by growing along its track.
import { countUp, motion } from './motion.js';

const NS = 'http://www.w3.org/2000/svg';
const el = (tag, props, ...children) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(props)) e.setAttribute(k, v);
  e.append(...children);
  return e;
};
let ids = 0;

// Where a strand goes: along the bottom, up and over in loops, then along the bottom again.
// `loops` are the heights of the loops from 0 to 1, `at` is where they start from 0 to 1, and `turn` is how tight they are.
export function track({ width, height, band, loops, at = 0.3, turn }) {
  const low = height - band / 2 - 1;
  const high = band / 2 + 1;
  const r = Math.min(turn, (low - high) / 2);
  const span = loops.length * 4 * r;
  let x = Math.max(r, Math.min(width - span - r, at * (width - span)));
  const d = [`M0 ${low}H${round(x)}`];
  loops.forEach((tall, i) => {
    const top = Math.min(low - 2 * r, low - (low - high) * tall);
    const floor = low - r;
    // The first turn leaves the line and the last one joins it again. Those between turn right round.
    d.push(i ? `V${round(top + r)}` : `a${r} ${r} 0 0 0 ${r} ${-r}V${round(top + r)}`);
    d.push(`a${r} ${r} 0 0 1 ${2 * r} 0V${round(floor)}`);
    d.push(i === loops.length - 1 ? `a${r} ${r} 0 0 0 ${r} ${r}` : `a${r} ${r} 0 0 0 ${2 * r} 0`);
    x += 4 * r;
  });
  d.push(`H${width}`);
  return d.join('');
}
const round = (n) => Math.round(n * 10) / 10;

// Every module gets its own shape, always the same one.
export function shapeOf(name) {
  let n = 2166136261;
  for (const c of name) n = Math.imul(n ^ c.charCodeAt(0), 16777619) >>> 0;
  const pick = (from, to) => { n = Math.imul(n ^ (n >>> 15), 2246822519) >>> 0; return from + ((n >>> 8) % 1000) / 1000 * (to - from); };
  const count = 2 + Math.floor(pick(0, 2.99));
  return { loops: Array.from({ length: count }, (_, i) => round(i === Math.floor(count / 2) ? 1 : pick(0.55, 1))), at: round(pick(0.12, 0.88) * 10) / 10 };
}

// Three strands cut out of one thick line, so it can be drawn and grown as one path.
function strands(d, strand, gap, more = {}) {
  const id = `strands-${++ids}`;
  const cut = (width, colour) => el('path', { d, fill: 'none', stroke: colour, 'stroke-width': width });
  const mask = el('mask', { id, maskUnits: 'userSpaceOnUse', x: -20, y: -20, width: 2000, height: 1400 },
    cut(3 * strand + 2 * gap, '#fff'), cut(strand + 2 * gap, '#000'), cut(strand, '#fff'));
  return { mask, line: (className) => el('path', { d, class: className, fill: 'none', 'stroke-width': 3 * strand + 2 * gap + 1, mask: `url(#${id})`, pathLength: 100, ...more }) };
}

// How far each noodle had got when it was last on screen, so it only grows by what is new.
const last = new Map();

// Call set(percent) when the number changes. `key` is what it stands for.
export function noodle({ key, percent, width = 480, height = 64, strand = 4, gap = 2, turn = 15, shape = shapeOf(key), path = null, className = '' }) {
  const band = 3 * strand + 2 * gap;
  const { mask, line } = strands(path || track({ width, height, band, turn, ...shape }), strand, gap);
  const fill = line('noodle-fill');
  const svg = el('svg', { class: `noodle ${className}`, viewBox: `0 0 ${width} ${height}`, 'aria-hidden': 'true' }, mask, line('noodle-track'), fill);
  const show = (now) => { fill.style.strokeDashoffset = String(100 - now); fill.style.opacity = now > 0 ? 1 : 0; };
  svg.set = (now) => { last.set(key, now); show(now); };
  const from = last.get(key) ?? 0;
  last.set(key, percent);
  if (from === percent || motion() === 'none') show(percent);
  else {
    show(from);
    // Two frames, so where it starts is on screen before it moves.
    requestAnimationFrame(() => requestAnimationFrame(() => show(last.get(key))));
  }
  svg.from = from;
  return svg;
}

// A number that counts from what it was, beside a noodle.
export function percentText(from, to, className) {
  const text = document.createElement('strong');
  text.className = `num ${className}`;
  let now = to;
  text.set = (next) => { countUp(now, next, (n) => { text.textContent = `${n}%`; }); now = next; };
  countUp(from, to, (n) => { text.textContent = `${n}%`; });
  return text;
}

// The logo, drawn in the theme's colours. With `draw` the noodle runs into the bowl and the chopsticks come in after it.
export function logo({ size, draw = false, tile = true }) {
  const N = 'M328 573V341A74 74 0 0 1 473.2 320.7L523.8 498.3A74 74 0 0 0 669 478V96';
  const { mask, line } = strands(N, 34, 13);
  mask.append(el('path', { d: 'M560 291L790 230', stroke: '#000', 'stroke-width': 121 }), el('path', { d: 'M200 640H900', stroke: '#000', 'stroke-width': 134 }));
  const art = el('g', { class: 'logo-art' }, line('logo-noodle'),
    el('path', { class: 'logo-sticks', d: 'M573 258L890 174M573 317L914 227', 'stroke-width': 24, 'stroke-linecap': 'round', fill: 'none' }),
    el('path', { class: 'logo-bowl', 'fill-rule': 'evenodd', d: 'M238 591H786C786 703 713 800 603 833L592 870H433L421 833C311 800 238 703 238 591ZM406 641L456 739L505 641ZM519 641L568 739L618 641Z' }));
  const clip = `tile-${++ids}`;
  return el('svg', { class: `logo${draw ? ' logo-draw' : ''}${tile ? ' logo-tile' : ''}`, viewBox: tile ? '100 100 824 824' : '220 90 720 790', width: size, height: size, 'aria-hidden': 'true' }, mask,
    ...(tile ? [el('clipPath', { id: clip }, el('rect', { x: 100, y: 100, width: 824, height: 824, rx: 200 })), el('g', { 'clip-path': `url(#${clip})` }, el('rect', { class: 'logo-back', x: 100, y: 100, width: 824, height: 824 }), art)] : [art]));
}
