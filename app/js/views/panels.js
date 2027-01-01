// The panels on the main menu, under and beside the modules.
import { h } from '../dom.js';
import { pinButton, reveal } from '../widgets.js';
import { activityText, strength } from '../activity.js';
import { longDate } from '../dates.js';
import { placeName } from '../refs.js';
import { questionCard } from './documents.js';

// The shelf already says the name of what is on it.
const shelved = (name, ...body) => h('div', { class: `panel panel-${name}` }, ...body);
const panel = (name, extra, ...body) => h('section', { class: `panel panel-${name.toLowerCase().replace(/ /g, '-')}` }, h('header', {}, h('h2', {}, name), extra), ...body);
const hint = (text) => h('p', { class: 'soft panel-hint' }, text);

const row = (place, detail, openPlace, extra) => h('li', { class: 'link' },
  h('button', { type: 'button', onclick: () => openPlace(place) }, h('span', { class: 'link-name' }, place.q ? place.q.source : placeName(place)), h('span', { class: 'soft link-detail' }, detail)), extra);

const SHORT = 5;

// `state.all` outlives the panel, so redrawing it doesn't fold a list you opened.
export function revisitPanel(items, openPlace, state) {
  if (!items.length) return shelved('revisit', hint('Questions you label and subtopics you rate 1 or 2 show up here, and ticked subtopics with questions left.'));
  const list = (some) => h('ul', { class: 'links' }, some.map((x) => row(x, `${x.mod.code}, ${x.why.toLowerCase()}`, openPlace)));
  if (items.length <= SHORT) return shelved('revisit', list(items));
  const rest = reveal(state.all, list(items.slice(SHORT)));
  const more = h('button', { type: 'button', class: 'soft panel-more' });
  const draw = () => {
    rest.show(state.all);
    more.setAttribute('aria-expanded', String(state.all));
    more.textContent = state.all ? 'Show fewer' : `Show all ${items.length}`;
  };
  more.addEventListener('click', () => { state.all = !state.all; draw(); });
  draw();
  return shelved('revisit', list(items.slice(0, SHORT)), rest, more);
}

const kind = ({ mod, sub, file }) => `${mod.code}, ${sub ? sub.topic.name : mod.files.find((folder) => folder.files.some((f) => f.file === file)).name.toLowerCase()}`;

export function pinnedPanel(pins, modules, openPlace, changed) {
  const places = pins.places(modules);
  if (!places.length) return shelved('pinned', hint('Press the pin on any subtopic or file to keep it here.'));
  return shelved('pinned', h('ul', { class: 'links' }, places.map((p) => {
    const li = row(p, kind(p), openPlace, pinButton(pins, p, () => {
      li.inert = true;
      li.style.height = `${li.offsetHeight}px`;
      requestAnimationFrame(() => li.classList.add('going'));
      setTimeout(changed, 180);
    }));
    return li;
  })));
}

export const recentPanel = (places, openPlace) => shelved('recent', places.length ? h('ul', { class: 'links' }, places.slice(0, SHORT).map((p) => row(p, kind(p), openPlace))) : hint('What you open shows up here.'));

export function notePanel(text, save) {
  const area = h('textarea', { rows: '4', 'aria-label': 'Quick note', placeholder: 'Things to ask or look up later', spellcheck: 'true' });
  area.value = text;
  area.addEventListener('input', () => save(area.value));
  return shelved('note', area);
}

const WEEKS = 26;

export function activityPanel(activity) {
  const weeks = activity.weeks(WEEKS);
  const today = weeks.at(-1).findLast(Boolean);
  let month = '';
  const months = weeks.map((week) => {
    const name = longDate(week[0]).split(' ')[1].slice(0, 3);
    const label = name === month ? '' : name;
    month = name;
    return h('span', {}, label);
  });
  // The first week can be the end of a month, with no room for its name before the next one.
  if (months[0].textContent && months[1].textContent) months[0].textContent = '';
  const summary = h('span', { class: 'soft' });
  const squares = weeks.flat().map((day) => [day, h('i', { class: day === today ? 'today' : day ? null : 'later' })]);
  squares.forEach(([, square], i) => square.style.setProperty('--week', Math.floor(i / 7)));
  // The same squares are kept, so one you add to changes colour gently.
  const update = () => {
    const now = activity.day(today);
    summary.textContent = `${activityText(now)}${now.total ? ' today' : ' ticked today'}`;
    for (const [day, square] of squares) {
      if (!day) continue;
      const did = activity.day(day);
      square.dataset.level = strength(did.total);
      square.title = `${longDate(day)}: ${activityText(did).toLowerCase()}`;
    }
  };
  update();
  const el = panel('Activity', summary,
    h('div', { class: 'grid', role: 'img', 'aria-label': 'What you ticked each day in the last six months' },
      h('div', { class: 'grid-months soft', 'aria-hidden': 'true' }, months),
      h('div', { class: 'grid-days' }, squares.map(([, square]) => square))));
  return { el, update };
}

export function dayPanel(pick, viewer, progress, openPlace, changed, checked) {
  if (!pick) return shelved('day', hint('Tick a subtopic, and a question from it appears here each day.'));
  const { mod, sub, q } = pick;
  const card = questionCard(viewer, mod, q, progress, { checked, onAnswered: () => { card.sync(); changed(); } });
  const el = shelved('day', card.el, h('button', { type: 'button', class: 'soft panel-more', onclick: () => openPlace({ mod, sub }) }, `From ${mod.code}, ${sub.name}`));
  el.destroy = card.destroy;
  return el;
}
