import { h, icon, iconButton } from '../dom.js';
import { bar, questionCount } from '../widgets.js';
import { countdown, longDate } from '../dates.js';

// The main menu: one row per module, with progress and the exam countdown.
export function menuView({ modules, progress, go, assets, install }) {
  const rows = modules.map((mod) => {
    const p = progress.module(mod);
    const exam = progress.exam(mod);
    const next = progress.next(mod);
    const q = progress.questions(mod);
    return h('li', { class: 'menu-row' },
      h('button', { type: 'button', class: 'menu-open', onclick: () => go({ view: 'module', mod: mod.id }) },
        h('span', { class: 'menu-name' }, h('strong', {}, mod.code), h('span', { class: 'soft' }, mod.name)),
        h('span', { class: 'menu-percent num' }, `${p.percent}%`),
        bar(p.percent),
        q.total > 0 && bar(q.percent, true),
        h('span', { class: 'menu-next soft' }, next ? `Next: ${next.name}` : 'Everything ticked'),
        h('span', { class: 'soft num' }, questionCount(q))),
      h('button', { type: 'button', class: 'menu-exam', title: 'Change the exam date', onclick: () => go({ view: 'settings', focus: mod.id }) },
        h('strong', { class: 'num' }, countdown(exam.date)),
        h('span', { class: 'soft' }, longDate(exam.date)),
        exam.placeholder && h('span', { class: 'placeholder' }, 'Placeholder date')));
  });

  return h('div', { class: 'screen menu' },
    h('header', { class: 'topbar drag' }, h('span', { class: 'fill' }), iconButton('settings', 'Settings', () => go({ view: 'settings' }))),
    h('main', { class: 'menu-main' },
      h('h1', {}, 'Noodle'),
      !assets.ready && missing(install),
      h('ul', { class: 'menu-list' }, rows)));
}

export function missing(install) {
  const note = h('p', { class: 'soft' }, 'Your notes, textbook and past papers are kept in a private GitHub repo. This Mac needs to be signed in to GitHub to download them.');
  const button = h('button', { type: 'button', class: 'btn primary' }, 'Download course files');
  button.addEventListener('click', async () => {
    button.disabled = true;
    button.textContent = 'Downloading…';
    const result = await install();
    if (result.ok) return;
    button.disabled = false;
    button.textContent = 'Try again';
    note.textContent = `The download didn't work. ${result.error}`;
  });
  return h('section', { class: 'missing' }, h('h2', {}, 'Course files are not on this Mac yet'), note, button);
}
