import { h, icon, iconButton } from './dom.js';
import { LEVELS } from './progress.js';
import { placeName } from './refs.js';

export const questionCount = ({ done, total }) => (total ? `${done} of ${total} question${total === 1 ? '' : 's'}` : 'No questions');

export const bar = (percent, quiet = false) => h('span', { class: quiet ? 'bar quiet' : 'bar', 'aria-hidden': 'true' }, h('span', { style: { '--to': `${percent}%` } }));

// Pins a subtopic or file to the main menu, or takes it off.
export function pinButton(pins, place, changed = () => {}) {
  const show = () => {
    const on = pins.has(place);
    el.setAttribute('aria-pressed', String(on));
    el.setAttribute('aria-label', `${on ? 'Unpin' : 'Pin'} ${placeName(place)}`);
    el.title = on ? 'Take off the main menu' : 'Pin to the main menu';
  };
  const el = iconButton('pin', '', (e) => {
    e.stopPropagation();
    if (pins.has(place)) pins.remove(place); else pins.add(place);
    show();
    changed();
  });
  el.classList.add('pin');
  show();
  return el;
}

export function tick(label, on, toggle) {
  const el = h('button', { type: 'button', class: 'tick', role: 'checkbox', 'aria-label': label }, h('span', {}, icon('check', 15)));
  el.show = (now) => el.setAttribute('aria-checked', String(now));
  el.show(on);
  el.addEventListener('click', (e) => {
    e.stopPropagation();
    const now = toggle();
    el.show(now);
    el.classList.toggle('pop', now);
  });
  return el;
}

// Four steps, 1 Lost to 4 Solid. Choosing the current one again clears it.
export function confidencePicker(level, choose) {
  const name = h('span', { class: 'conf-name soft' });
  const steps = LEVELS.map((label, i) => h('button', {
    type: 'button', role: 'radio', title: `${i + 1}, ${label}`, 'aria-label': `Confidence ${i + 1} of 4, ${label}`, onclick: () => show(choose(i + 1)),
  }, String(i + 1)));
  const show = (now) => {
    steps.forEach((s, i) => {
      s.classList.toggle('on', i < now);
      s.setAttribute('aria-checked', String(i + 1 === now));
    });
    name.textContent = now ? LEVELS[now - 1] : 'Rate it';
  };
  show(level);
  return h('div', { class: 'conf', role: 'radiogroup', 'aria-label': 'How confident are you?' }, name, h('span', { class: 'conf-steps' }, steps));
}

export const confidenceDots = (level) => h('span', { class: 'conf-dots', title: level ? `Confidence ${level} of 4, ${LEVELS[level - 1]}` : 'Not rated yet' },
  LEVELS.map((_, i) => h('i', { class: i < level ? 'on' : '' })));
