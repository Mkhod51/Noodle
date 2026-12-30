// How things move. Settings has three choices, and a Mac that asks for less motion always gets none.
const root = typeof document === 'undefined' ? null : document.documentElement;
const less = typeof matchMedia === 'undefined' ? { matches: true } : matchMedia('(prefers-reduced-motion: reduce)');

export const motion = () => (less.matches ? 'none' : root?.dataset.motion || 'lively');

// Runs from one whole number to another. show() is called at once, and at the end with exactly `to`.
export function countUp(from, to, show, time = 900) {
  if (from === to || motion() === 'none') { show(to); return; }
  show(from);
  const start = performance.now();
  const step = (now) => {
    const t = Math.min(1, Math.max(0, (now - start) / time));
    show(Math.round(from + (to - from) * (1 - (1 - t) ** 3)));
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// ---------- From one screen to the next ----------
// Things with the same name on both screens move from one place to the other. Names: title, noodle, percent.
export const mark = (el, name) => { if (el) el.dataset.morph = name; return el; };

// Names only these on the screen that is about to go.
export function morph(parts) {
  document.querySelectorAll('[data-morph]').forEach((e) => { delete e.dataset.morph; });
  for (const [name, el] of Object.entries(parts)) mark(el, name);
}

let waiting = null;

// `kind` is in, out or theme. If another change comes before this one is on screen, the newer one is drawn.
export function transition(kind, update) {
  if (motion() === 'none' || !document.startViewTransition || document.hidden) { waiting = null; update(); return; }
  if (waiting) { waiting = update; return; }
  waiting = update;
  root.dataset.move = kind;
  const moving = document.startViewTransition(() => { const run = waiting; waiting = null; run?.(); });
  moving.ready.catch(() => {});
  moving.finished.catch(() => {}).then(() => { if (moving === latest) delete root.dataset.move; });
  latest = moving;
}
let latest = null;

// A theme spreads out from where you pressed.
export function spread(at, update) {
  const box = at.getBoundingClientRect();
  root.style.setProperty('--from-x', `${box.left + box.width / 2}px`);
  root.style.setProperty('--from-y', `${box.top + box.height / 2}px`);
  transition('theme', update);
}

// Marks the bar under or behind the chosen button, and slides it when the choice changes.
export function slider(row) {
  const thumb = document.createElement('i');
  thumb.className = 'thumb';
  thumb.setAttribute('aria-hidden', 'true');
  row.prepend(thumb);
  const place = () => {
    const on = row.querySelector(':scope > [aria-checked="true"], :scope > [aria-selected="true"]');
    if (!on?.offsetWidth) { thumb.style.opacity = 0; return; }
    const fresh = thumb.style.opacity !== '1';
    if (fresh) thumb.style.transition = 'none';
    Object.assign(thumb.style, { opacity: 1, width: `${on.offsetWidth}px`, height: `${on.offsetHeight}px`, transform: `translate(${on.offsetLeft}px, ${on.offsetTop}px)` });
    if (fresh) { thumb.getBoundingClientRect(); thumb.style.transition = ''; }
  };
  new ResizeObserver(place).observe(row);
  return place;
}
