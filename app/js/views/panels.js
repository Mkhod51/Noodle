// The panels on the main menu, under and beside the modules.
import { h, icon } from '../dom.js';
import { isoDay, longDate } from '../dates.js';
import { LEAST, MOST, beenOver, makePlan, pack, unpack } from '../plan.js';
import { pinButton, reveal, tick } from '../widgets.js';
import { activityText, strength } from '../activity.js';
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

const timeOf = (n) => (n < 60 ? `${n} min` : [`${Math.floor(n / 60)} h`, n % 60 && `${n % 60} min`].filter(Boolean).join(' '));

// "I have 45 minutes", then what to do with them. The plan stays for the day, and nothing in it changes unless you ask.
// `changed(mod)` hears about every tick that is a real one.
export function planPanel({ modules, progress, saved, results, openPlace, changed }) {
  const today = () => isoDay(new Date());
  const kept = () => saved.get('plan') || null;
  const el = shelved('plan');
  const ask = () => {
    const input = h('input', { type: 'number', class: 'num', min: String(LEAST), max: String(MOST), step: '5', value: String(kept()?.minutes || 45), 'aria-label': 'Minutes you have' });
    const say = h('p', { class: 'soft panel-hint', role: 'status' }, 'Noodle picks from your exam dates, what isn’t ticked, and what was shaky or lost you marks.');
    const make = (e) => {
      e.preventDefault();
      const minutes = Math.min(MOST, Math.max(LEAST, Math.round(Number(input.value)) || 45));
      const been = beenOver(kept(), today());
      const plan = makePlan({ modules, progress, minutes, results: results(), been, today: today() });
      if (!plan.length) { say.textContent = 'There’s nothing left to plan. Everything is ticked, skipped, or its exam is over.'; return; }
      saved.set('plan', { day: today(), minutes, items: pack(plan), been });
      show();
    };
    return [h('form', { class: 'plan-ask', onsubmit: make }, h('label', {}, 'I have', input, 'minutes'), h('button', { type: 'submit', class: 'btn primary' }, 'Plan it')), say];
  };
  const list = (items) => {
    const sum = h('span', { class: 'soft num' });
    const draw = () => {
      const now = unpack(kept(), modules, progress);
      const left = now.filter((x) => !x.done);
      sum.textContent = left.length ? `${timeOf(left.reduce((n, x) => n + x.minutes, 0))} left` : 'All done for today';
    };
    const rows = items.map((x) => {
      const { mod, sub, q } = x;
      const name = q ? q.source : x.part ? `Start ${sub.name}` : x.own ? `${sub.name} again` : sub.name;
      const toggle = () => {
        if (x.own) {
          const plan = kept();
          x.done = !x.done;
          saved.set('plan', { ...plan, items: plan.items.map((item, at) => (at === x.at ? { ...item, ticked: x.done } : item)) });
        } else {
          x.done = q ? progress.toggleAnswered(mod, q) : progress.toggleDone(mod, sub);
          changed(mod);
        }
        li.dataset.done = String(x.done);
        draw();
        return x.done;
      };
      const li = h('li', { class: 'link', 'data-done': String(x.done) }, tick(`Done: ${name}`, x.done, toggle),
        h('button', { type: 'button', onclick: () => openPlace({ mod, sub, ...(q && { q }) }) }, h('span', { class: 'link-name' }, name), h('span', { class: 'soft link-detail' }, `${mod.code}, ${q && !x.own ? `${sub.name}, ` : ''}${x.why}`)),
        h('span', { class: 'soft num plan-time' }, timeOf(x.minutes)));
      return li;
    });
    draw();
    return [h('ul', { class: 'links' }, rows), h('div', { class: 'plan-foot' }, sum, h('button', { type: 'button', class: 'btn quiet', onclick: () => el.replaceChildren(...ask()) }, 'Plan again'))];
  };
  const show = () => {
    const items = kept()?.day === today() ? unpack(kept(), modules, progress) : [];
    el.replaceChildren(...(items.length ? list(items) : ask()));
  };
  show();
  return el;
}

// How many things in today's plan are still to do.
export function planLeft(saved, modules, progress) {
  const plan = saved.get('plan');
  return plan?.day === isoDay(new Date()) ? unpack(plan, modules, progress).filter((x) => !x.done).length : 0;
}
