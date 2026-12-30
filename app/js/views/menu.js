import { h, icon, iconButton } from '../dom.js';
import { bar, questionCount } from '../widgets.js';
import { countdown, isoDay, longDate } from '../dates.js';
import { createViewer } from '../pdf.js';
import { placeName, refOf, sameRef } from '../refs.js';
import { questionOfTheDay, revisit } from '../suggest.js';
import { activityPanel, dayPanel, notePanel, pinnedPanel, recentPanel, revisitPanel } from './panels.js';

// The main menu: where you stopped and the modules first, then the quieter panels.
export function menuView({ modules, progress, places, recent, pins, activity, saved, openPlace, go, folder }) {
  const last = continueWith(places.last(modules), progress);

  const moduleRow = (mod) => {
    const p = progress.module(mod);
    const exam = progress.exam(mod);
    const next = progress.next(mod);
    const q = progress.questions(mod);
    const count = h('span', { class: 'soft num' }, questionCount(q));
    const questionBar = q.total > 0 && bar(q.percent, true);
    const el = h('li', { class: 'menu-row' },
      h('button', { type: 'button', class: 'menu-open', onclick: () => go({ view: 'module', mod: mod.id }) },
        h('span', { class: 'menu-name' }, h('strong', {}, mod.code), h('span', { class: 'soft' }, mod.name)),
        h('span', { class: 'menu-percent num' }, `${p.percent}%`),
        bar(p.percent),
        questionBar,
        h('span', { class: 'menu-next soft' }, next ? `Next: ${next.name}` : p.done === p.total ? 'Everything ticked' : 'Only skipped ones left'),
        count),
      h('button', { type: 'button', class: 'menu-exam', title: 'Change the exam date', onclick: () => go({ view: 'settings', focus: mod.id }) },
        h('strong', { class: 'num' }, countdown(exam.date)),
        h('span', { class: 'soft' }, longDate(exam.date)),
        exam.placeholder && h('span', { class: 'placeholder' }, 'Placeholder date')));
    const update = () => {
      const now = progress.questions(mod);
      count.textContent = questionCount(now);
      if (questionBar) questionBar.set(now.percent);
    };
    return { el, update };
  };

  const el = h('div', { class: 'screen menu' });
  const viewer = createViewer(el);
  const rows = modules.map(moduleRow);
  // Each slot is redrawn on its own, so ticking the question of the day doesn't close its answer.
  const slot = (draw) => {
    const box = h('div', { class: 'slot' });
    const redraw = () => box.replaceChildren(...[draw()].filter(Boolean));
    redraw();
    return { box, redraw };
  };
  const days = activityPanel(activity);
  const revisitState = { all: false };
  const revisitSlot = slot(() => revisitPanel(revisit(modules, progress), openPlace, revisitState));
  const pinnedSlot = slot(() => pinnedPanel(pins, modules, openPlace, () => pinnedSlot.redraw()));
  const seen = recent.places(modules).filter((p) => !last || !sameRef(refOf(p), refOf(last)));

  const today = isoDay(new Date());
  const pick = questionOfTheDay(modules, progress, saved.get('daily'), today);
  if (pick) saved.set('daily', { day: today, mod: pick.mod.id, q: pick.q.id });

  el.append(
    h('header', { class: 'topbar drag' }, h('span', { class: 'fill' }), iconButton('settings', 'Settings', () => go({ view: 'settings' }))),
    h('main', { class: 'menu-main' },
      h('h1', {}, 'Noodle'),
      folder.broken.length > 0 && h('section', { class: 'missing' }, h('h2', {}, `${folder.broken.join(' and ')} couldn’t be opened`), h('p', { class: 'soft' }, 'Its module.json is damaged. The copy beside it, module.json.bak, is from just before the last change.')),
      !modules.length ? welcome(go) :
      h('div', { class: 'menu-cols' },
        h('div', { class: 'menu-wide' },
          last && h('button', { type: 'button', class: 'menu-continue', onclick: () => openPlace(last) },
            h('span', { class: 'menu-place' }, h('strong', {}, placeName(last)), h('span', { class: 'soft' }, `${last.mod.code}, ${last.sub ? last.sub.topic.name : 'whole file'}`)),
            h('span', { class: 'btn primary' }, 'Continue')),
          h('ul', { class: 'menu-list' }, rows.map((r) => r.el),
            h('li', {}, h('button', { type: 'button', class: 'menu-add', onclick: () => go({ view: 'add' }) }, icon('plus', 14), 'Add a module'))),
          days.el,
          dayPanel(pick, viewer, progress, openPlace, () => { rows.forEach((r) => r.update()); days.update(); revisitSlot.redraw(); })),
        h('div', { class: 'menu-narrow' },
          revisitSlot.box,
          pinnedSlot.box,
          recentPanel(seen, openPlace),
          notePanel(saved.get('note') || '', (text) => saved.set('note', text))))));

  return { el, destroy: () => viewer.destroy() };
}

// Where you stopped. If you have skipped that subtopic since, the module's next one instead.
function continueWith(last, progress) {
  if (!last?.sub || !progress.isSkipped(last.mod, last.sub)) return last;
  const next = progress.next(last.mod);
  return next && { mod: last.mod, sub: next };
}

// Before there is anything to show.
const welcome = (go) => h('section', { class: 'welcome' }, h('h2', {}, 'Add your first module'),
  h('p', { class: 'soft' }, 'Download your module’s files from your university’s site and drop them in. Noodle turns them into topics you can study side by side with their questions, and everything stays on this Mac unless you choose to set it up with AI.'),
  h('button', { type: 'button', class: 'btn primary', onclick: () => go({ view: 'add' }) }, 'Add a module'));
