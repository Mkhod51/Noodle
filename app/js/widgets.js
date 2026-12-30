import { h, icon, iconButton } from './dom.js';
import { LABELS, LEVELS } from './progress.js';
import { placeName } from './refs.js';
import { play } from './sound.js';

export const questionCount = ({ done, total }) => (total ? `${done} of ${total} question${total === 1 ? '' : 's'}` : 'No questions');

// Keep the bar and call `set` when the number changes, so it moves from where it was.
export function bar(percent, quiet = false) {
  const fill = h('span');
  const el = h('span', { class: quiet ? 'bar quiet' : 'bar', 'aria-hidden': 'true' }, fill);
  el.set = (now) => fill.style.setProperty('--to', `${now}%`);
  el.set(percent);
  return el;
}

// Slides its contents open and shut. Shut contents can't be clicked or reached with Tab.
export function reveal(open, ...children) {
  const el = h('div', { class: 'reveal' }, h('div', {}, children));
  el.show = (on) => { el.inert = !on; el.dataset.open = String(on); };
  el.show(open);
  return el;
}

// Puts a subtopic off on purpose, or brings it back.
export function skipButton(progress, mod, sub, changed) {
  const el = h('button', { type: 'button', class: 'btn skip' });
  el.show = () => {
    const on = progress.isSkipped(mod, sub);
    el.hidden = progress.isDone(mod, sub);
    el.textContent = on ? 'Skipped' : 'Skip';
    el.setAttribute('aria-pressed', String(on));
    el.setAttribute('aria-label', on ? `Stop skipping ${sub.name}` : `Skip ${sub.name} for now`);
    el.title = on ? 'Bring it back' : 'Leave this for later';
  };
  el.addEventListener('click', () => { progress.toggleSkipped(mod, sub); el.show(); changed(); });
  el.show();
  return el;
}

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
    play(now ? 'tick' : 'untick');
    el.show(now);
    el.classList.toggle('pop', now);
  });
  return el;
}

// Labels a question shaky or needing another look. Choosing the current one again takes it off.
export function labelPicker(source, current, choose) {
  const buttons = LABELS.map(({ id, name }) => h('button', { type: 'button', class: 'btn label', onclick: () => el.show(choose(id)) }, name));
  const el = h('span', { class: 'labels', role: 'group', 'aria-label': `Label ${source}` }, buttons);
  el.show = (now) => buttons.forEach((b, i) => {
    const on = LABELS[i].id === now;
    b.setAttribute('aria-pressed', String(on));
    b.title = on ? 'Take this label off' : 'Keep this question under Revisit on the main menu';
  });
  el.show(current);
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
