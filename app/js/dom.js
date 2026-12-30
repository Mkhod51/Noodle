// h('button', { class: 'x', onclick: fn }, 'Text', child) makes an element.
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key === 'style') for (const [k, v] of Object.entries(value)) el.style.setProperty(k, v);
    else if (key === 'value') el.value = value;
    else el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

const NS = 'http://www.w3.org/2000/svg';
const PATHS = {
  right: 'M6 3.5l4.5 4.5L6 12.5',
  left: 'M10 3.5L5.5 8l4.5 4.5',
  close: 'M4.5 4.5l7 7M11.5 4.5l-7 7',
  plus: 'M8 3v10M3 8h10',
  minus: 'M3 8h10',
  check: 'M3.5 8.4l3 3 6-7',
  copy: 'M6 5.5h7.5V13H6zM10 5.5V3H2.5v7.5H6',
  ask: 'M2.5 3.5h11v7.5H8l-3 2.5V11H2.5z',
  mic: 'M8 2.5a2 2 0 0 1 2 2v3a2 2 0 0 1-4 0v-3a2 2 0 0 1 2-2zM3.8 7.5a4.2 4.2 0 0 0 8.4 0M8 11.7v2',
  scan: 'M2.5 5.5v-3h3M10.5 2.5h3v3M13.5 10.5v3h-3M5.5 13.5h-3v-3M5 6.2h6M5 8.4h6M5 10.6h3.5',
  pin: 'M5.5 2.5h5M6.5 2.5v4L4.5 9v1h7V9l-2-2.5v-4M8 10v3.5',
  split: 'M2.5 3.5h11v9h-11zM8 3.5v9',
  single: 'M2.5 3.5h11v9h-11z',
  chatSide: 'M2.5 3.5h11v9h-11zM10 3.5v9',
  chatBottom: 'M2.5 3.5h11v9h-11zM2.5 9.5h11',
  globe: 'M8 2.2a5.8 5.8 0 1 0 0 11.6A5.8 5.8 0 0 0 8 2.2zM2.2 8h11.6M8 2.2c3.2 3.4 3.2 8.2 0 11.6M8 2.2c-3.2 3.4-3.2 8.2 0 11.6',
  settings: 'M2.5 5h6M12 5h1.5M2.5 11H4M7.5 11h6M10.2 3.4v3.2M5.8 9.4v3.2',
};

export function icon(name, size = 16) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', `icon icon-${name}`);
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', PATHS[name]);
  svg.append(path);
  return svg;
}

export function iconButton(name, label, onclick, props = {}) {
  return h('button', { type: 'button', class: 'icon-btn', 'aria-label': label, title: label, onclick, ...props }, icon(name));
}

// Fades something out, then takes it away. A timer, because with reduced motion no animation ever ends.
export function leave(el) {
  el.inert = true;
  el.classList.add('leaving');
  setTimeout(() => el.remove(), 120);
}

let timer = null;
export function toast(text) {
  document.querySelector('.toast')?.remove();
  clearTimeout(timer);
  const el = h('div', { class: 'toast', role: 'status' }, text);
  document.body.append(el);
  timer = setTimeout(() => leave(el), 2600);
}
