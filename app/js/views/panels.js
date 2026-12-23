// The panels on the main menu, under and beside the modules.
import { h } from '../dom.js';
import { pinButton } from '../widgets.js';
import { activityText, strength } from '../activity.js';
import { longDate } from '../dates.js';
import { placeName } from '../refs.js';
import { questionCard } from './documents.js';

const panel = (name, extra, ...body) => h('section', { class: `panel panel-${name.toLowerCase().replace(/ /g, '-')}` }, h('header', {}, h('h2', {}, name), extra), ...body);
const hint = (text) => h('p', { class: 'soft panel-hint' }, text);

const row = (place, detail, openPlace, extra) => h('li', { class: 'link' },
  h('button', { type: 'button', onclick: () => openPlace(place) }, h('span', { class: 'link-name' }, placeName(place)), h('span', { class: 'soft link-detail' }, detail)), extra);

const SHORT = 5;

export function revisitPanel(items, openPlace) {
  if (!items.length) return panel('Revisit', null, hint('Subtopics you rate 1 or 2 show up here, and ticked ones with questions left.'));
  const list = h('ul', { class: 'links' });
  const more = items.length > SHORT && h('button', { type: 'button', class: 'soft panel-more' });
  let all = false;
  const draw = () => {
    list.replaceChildren(...(all ? items : items.slice(0, SHORT)).map((x) => row(x, `${x.mod.code}, ${x.why.toLowerCase()}`, openPlace)));
    if (more) more.textContent = all ? 'Show fewer' : `Show all ${items.length}`;
  };
  if (more) more.addEventListener('click', () => { all = !all; draw(); });
  draw();
  return panel('Revisit', null, list, more);
}

const kind = ({ mod, sub, file }) => `${mod.code}, ${sub ? sub.topic.name : mod.files.find((folder) => folder.files.some((f) => f.file === file)).name.toLowerCase()}`;

export function pinnedPanel(pins, modules, openPlace, changed) {
  const places = pins.places(modules);
  if (!places.length) return panel('Pinned', null, hint('Press the pin on any subtopic or file to keep it here.'));
  return panel('Pinned', null, h('ul', { class: 'links' }, places.map((p) => row(p, kind(p), openPlace, pinButton(pins, p, changed)))));
}

export const recentPanel = (places, openPlace) => places.length > 0 && panel('Recent', null, h('ul', { class: 'links' }, places.slice(0, SHORT).map((p) => row(p, kind(p), openPlace))));

export function notePanel(text, save) {
  const area = h('textarea', { rows: '4', 'aria-label': 'Quick note', placeholder: 'Things to ask or look up later', spellcheck: 'true' });
  area.value = text;
  area.addEventListener('input', () => save(area.value));
  return panel('Quick note', null, area);
}

const WEEKS = 52;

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
  // A month that starts in the last column has no room for its name before the next one.
  if (months[0].textContent && months[1].textContent) months[0].textContent = '';
  const now = activity.day(today);
  return panel('Activity', h('span', { class: 'soft' }, `${activityText(now)}${now.total ? ' today' : ' ticked today'}`),
    h('div', { class: 'grid', role: 'img', 'aria-label': `What you ticked each day in the last year` },
      h('div', { class: 'grid-months soft', 'aria-hidden': 'true' }, months),
      h('div', { class: 'grid-days' }, weeks.flat().map((day) => (day
        ? h('i', { class: day === today ? 'today' : null, 'data-level': strength(activity.day(day).total), title: `${longDate(day)}: ${activityText(activity.day(day)).toLowerCase()}` })
        : h('i', { class: 'later' }))))));
}

export function dayPanel(pick, viewer, progress, openPlace, changed) {
  if (!pick) return panel('Question of the day', null, hint('Tick a subtopic, and a question from it appears here each day.'));
  const { mod, sub, q } = pick;
  const card = questionCard(viewer, mod, q, progress, { onAnswered: () => { card.sync(); changed(); } });
  return panel('Question of the day', h('button', { type: 'button', class: 'soft panel-more', onclick: () => openPlace({ mod, sub }) }, `${mod.code}, ${sub.name}`), card.el);
}
