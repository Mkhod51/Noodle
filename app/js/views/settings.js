import { h, iconButton } from '../dom.js';
import { THEMES } from '../settings.js';
import { countdown, longDate, validDate } from '../dates.js';
import { missing } from './menu.js';

const choice = (name, options, current, pick, className) => {
  const buttons = options.map((o) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(o.id === current), 'data-theme': className === 'themes' ? o.id : null, onclick: () => {
    for (const b of buttons) b.setAttribute('aria-checked', 'false');
    buttons[options.indexOf(o)].setAttribute('aria-checked', 'true');
    pick(o.id);
  } }, className === 'themes' && h('span', { class: 'swatch', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), h('span', {}, o.name)));
  return h('div', { class: className, role: 'radiogroup', 'aria-label': name }, buttons);
};

export function settingsView({ modules, progress, settings, back, assets, install, state }) {
  const exams = modules.map((mod) => {
    const note = h('span', { class: 'exam-note' });
    const input = h('input', { type: 'date', 'aria-label': `Exam date for ${mod.code}` });
    const clear = h('button', { type: 'button', class: 'btn', onclick: () => { progress.setExam(mod, null); draw(); } }, 'Clear');
    const draw = () => {
      const exam = progress.exam(mod);
      input.value = exam.date;
      clear.hidden = exam.placeholder;
      note.className = exam.placeholder ? 'exam-note placeholder' : 'exam-note soft';
      note.textContent = exam.placeholder ? `Placeholder, set the real date (${countdown(exam.date)})` : `${longDate(exam.date)}, ${countdown(exam.date).toLowerCase()}`;
    };
    input.addEventListener('change', () => { if (validDate(input.value)) progress.setExam(mod, input.value); draw(); });
    draw();
    if (state.focus === mod.id) requestAnimationFrame(() => input.focus());
    return h('div', { class: 'exam' }, h('strong', {}, mod.code), input, note, clear);
  });

  const update = h('button', { type: 'button', class: 'btn' }, 'Check for new files');
  update.addEventListener('click', async () => {
    update.disabled = true;
    update.textContent = 'Checking…';
    const result = await install();
    update.disabled = false;
    update.textContent = result.ok ? 'Up to date' : 'Try again';
    if (!result.ok) where.textContent = result.error;
  });
  const where = h('p', { class: 'soft' }, 'Notes, textbook, sheets and past papers are on this Mac and work offline.');

  return h('div', { class: 'screen settings' },
    h('header', { class: 'topbar drag' }, iconButton('left', 'Back', back), h('strong', {}, 'Settings')),
    h('main', { class: 'settings-main' },
      h('section', {}, h('h2', {}, 'Colour theme'), choice('Colour theme', THEMES, settings.get('theme'), (id) => settings.set('theme', id), 'themes')),
      h('section', {}, h('h2', {}, 'Pages'), choice('Pages', [{ id: 'dark', name: 'Match the theme' }, { id: 'white', name: 'White paper' }], settings.get('pages'), (id) => settings.set('pages', id), 'segments')),
      h('section', {}, h('h2', {}, 'Exam dates'), exams),
      assets.ready ? h('section', {}, h('h2', {}, 'Course files'), where, update) : missing(install)));
}
