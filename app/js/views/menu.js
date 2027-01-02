import { h, icon, iconButton } from '../dom.js';
import { countdown, isoDay, longDate } from '../dates.js';
import { logo, noodle, percentText } from '../noodle.js';
import { mark, morph, slider } from '../motion.js';
import { createViewer } from '../pdf.js';
import { placeName, refOf, sameRef } from '../refs.js';
import { SHELVES } from '../settings.js';
import { questionOfTheDay, revisit } from '../suggest.js';
import { activityPanel, dayPanel, notePanel, pinnedPanel, planLeft, planPanel, recentPanel, revisitPanel } from './panels.js';

// As in the logo, the big noodle hangs in from the top.
const HERO = 'M60 -20V164a38 38 0 0 0 76 0V100a38 38 0 0 1 76 0V164a38 38 0 0 0 76 0V65a38 38 0 0 1 76 0V164a38 38 0 0 0 38 38H580';

// Things only arrive one after another the first time the menu is drawn.
let arrived = false;

// The main menu: where you stopped, then the modules, then one shelf that holds the rest.
export function menuView({ modules, progress, settings, places, recent, pins, activity, saved, checked, openPlace, go, folder, from }) {
  const last = continueWith(places.last(modules), progress);
  let order = 0;
  const arrive = (el) => { if (!arrived) { el.classList.add('arrive'); el.style.setProperty('--order', order++); } return el; };

  // Ticks in today's plan move the noodles above it.
  const moved = new Map();
  const moduleCard = (mod) => {
    const p = progress.module(mod);
    const exam = progress.exam(mod);
    const strand = noodle({ key: mod.id, percent: p.percent });
    const percent = percentText(strand.from, p.percent, 'mod-percent');
    const name = h('strong', { class: 'mod-name' }, mod.name || mod.code);
    const parts = { title: name, noodle: strand, percent };
    moved.set(mod.id, () => { const now = progress.module(mod).percent; strand.set(now); percent.set(now); });
    if (from?.view === 'module' && from.mod === mod.id) for (const [n, part] of Object.entries(parts)) mark(part, n);
    return arrive(h('li', { class: 'mod-card' },
      h('button', { type: 'button', class: 'mod-open', onclick: () => { morph(parts); go({ view: 'module', mod: mod.id }); } },
        h('span', { class: 'mod-code' }, mod.name ? mod.code : ''), name, strand, percent),
      h('button', { type: 'button', class: 'mod-exam', title: `Exam on ${longDate(exam.date)}. Press to change it.`, onclick: () => go({ view: 'settings', focus: mod.id }) },
        exam.placeholder ? 'Set exam date' : countdown(exam.date))));
  };

  const hero = () => {
    const percent = progress.module(last.mod).percent;
    const title = h('span', { class: 'hero-title' }, placeName(last));
    if (from?.view === 'study' && from.mod === last.mod.id && (!from.sub || from.sub === last.sub?.id)) mark(title, 'title');
    return arrive(h('button', { type: 'button', class: 'hero', onclick: () => { morph({ title }); openPlace(last); } },
      noodle({ key: `hero/${last.mod.id}`, percent, width: 560, height: 230, strand: 13, gap: 5, path: HERO, className: 'hero-noodle' }),
      h('span', { class: 'hero-text' }, h('span', { class: 'hero-place' }, last.sub ? `${last.mod.code}, ${last.sub.topic.name}` : last.mod.code), title,
        h('span', { class: 'btn primary hero-go' }, 'Continue', icon('right', 14)))));
  };

  const el = h('div', { class: 'screen menu' });
  const viewer = createViewer(el);
  const days = settings.get('activity') && modules.length > 0 && activityPanel(activity);
  const seen = recent.places(modules).filter((p) => !last || !sameRef(refOf(p), refOf(last)));

  // ---------- The shelf ----------
  const made = new Map();
  const shelf = () => {
    const today = isoDay(new Date());
    const again = revisit(modules, progress);
    const pinned = pins.places(modules);
    const revisitState = { all: false };
    // Each is made the first time it is chosen, then kept, so an answer you opened stays open.
    const make = {
      'Today’s plan': () => planPanel({ modules, progress, saved, results: () => saved.get('results') || [], openPlace, changed: (mod) => { moved.get(mod.id)?.(); if (days) days.update(); made.delete('Revisit'); } }),
      Revisit: () => revisitPanel(revisit(modules, progress), openPlace, revisitState),
      Pinned: () => pinnedPanel(pins, modules, openPlace, () => { made.delete('Pinned'); show('Pinned'); }),
      Recent: () => recentPanel(seen, openPlace),
      'Question of the day': () => {
        const pick = questionOfTheDay(modules, progress, saved.get('daily'), today);
        if (pick) saved.set('daily', { day: today, mod: pick.mod.id, q: pick.q.id });
        return dayPanel(pick, viewer, progress, openPlace, () => { if (days) days.update(); made.delete('Revisit'); }, checked);
      },
      Note: () => notePanel(saved.get('note') || '', (text) => saved.set('note', text)),
    };
    const counts = { 'Today’s plan': planLeft(saved, modules, progress), Revisit: again.length, Pinned: pinned.length };
    const names = SHELVES.filter((name) => !settings.get('hidden').includes(name));
    if (!names.length) return null;
    const body = h('div', { class: 'shelf-body' });
    const tabs = names.map((name) => h('button', { type: 'button', role: 'tab', onclick: () => { saved.set('shelf', name); show(name); } }, name, counts[name] > 0 && h('span', { class: 'soft num' }, counts[name])));
    const row = h('div', { class: 'shelf-tabs', role: 'tablist' }, tabs);
    const place = slider(row);
    function show(name) {
      tabs.forEach((t, i) => t.setAttribute('aria-selected', String(names[i] === name)));
      if (!made.has(name)) made.set(name, make[name]());
      body.replaceChildren(made.get(name));
      place();
    }
    const start = saved.get('shelf');
    show(names.includes(start) ? start : names.find((n) => counts[n] > 0) || names[0]);
    return h('section', { class: 'shelf' }, row, body);
  };

  const below = modules.length > 0 && [shelf(), days && days.el].filter(Boolean);
  el.append(
    h('header', { class: 'topbar drag' }, h('span', { class: 'brand' }, logo({ size: 26 }), h('strong', {}, 'Noodle')), h('span', { class: 'fill' }),
      modules.length > 0 && h('button', { type: 'button', class: 'btn quiet with-icon', onclick: () => go({ view: 'add' }) }, icon('plus', 14), 'Add a module'),
      iconButton('settings', 'Settings', () => go({ view: 'settings' }))),
    h('main', { class: 'menu-main' },
      folder.broken.length > 0 && h('section', { class: 'missing' }, h('h2', {}, `${folder.broken.join(' and ')} couldn’t be opened`), h('p', { class: 'soft' }, 'Its module.json is damaged. The copy beside it, module.json.bak, is from just before the last change.')),
      !modules.length ? welcome(go) : [
        last && hero(),
        h('ul', { class: `mod-grid${modules.length === 1 ? ' one' : ''}` }, modules.map(moduleCard)),
        below.length > 0 && arrive(h('div', { class: `menu-below${below.length === 1 ? ' one' : ''}` }, below))]));
  arrived = true;

  return { el, destroy: () => { made.forEach((panel) => panel.destroy?.()); viewer.destroy(); } };
}

// Where you stopped. If you have finished or skipped that subtopic since, the module's next one instead.
function continueWith(last, progress) {
  if (!last?.sub) return last;
  const skipped = progress.isSkipped(last.mod, last.sub);
  if (!skipped && !progress.isDone(last.mod, last.sub)) return last;
  const next = progress.next(last.mod);
  if (next) return { mod: last.mod, sub: next };
  return skipped ? null : last;
}

// Before there is anything to show.
const welcome = (go) => h('section', { class: 'welcome first' }, logo({ size: 230, draw: true, tile: false }), h('h1', {}, 'Add your first module'),
  h('p', { class: 'soft' }, 'Drop in the files from your university’s site. Noodle turns them into topics you can study side by side with their questions, and everything stays on this Mac unless you choose to set it up with AI.'),
  h('button', { type: 'button', class: 'btn primary big', onclick: () => go({ view: 'add' }) }, 'Add a module'));
