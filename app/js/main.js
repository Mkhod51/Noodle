import { loadModules } from './modules.js';
import { forget } from './course.js';
import { forgetFiles, pageText } from './pdf.js';
import { createSetup } from './setup/service.js';
import { createChecked } from './checked.js';
import { createProgress } from './progress.js';
import { createActivity } from './activity.js';
import { isoDay } from './dates.js';
import { createPlaces } from './places.js';
import { createRefs } from './refs.js';
import { createSettings, assistant } from './settings.js';
import { watchModel } from './model.js';
import { connect, createChats } from './chat.js';
import { createAnothers } from './another.js';
import { createExams } from './exam.js';
import { questionText } from './questions.js';
import { sure } from './sure.js';
import { readRequest, request, problem, NAMES } from './tutor.js';
import { createListener } from './listen.js';
import { createScanner } from './scan.js';
import { transition } from './motion.js';
import { useSounds } from './sound.js';
import { closePop } from './views/pop.js';
import { menuView } from './views/menu.js';
import { moduleView, readAllLectures } from './views/module.js';
import { addView, setupView } from './views/setup.js';
import { studyView } from './views/study.js';
import { lectureView } from './views/lecture.js';
import { examView } from './views/exam.js';
import { settingsView } from './views/settings.js';

const root = document.getElementById('app');
const data = await window.noodle.load();
const saved = {
  get: (key) => data[key],
  set(key, value) { data[key] = value; window.noodle.save(key, value); },
};
const settings = createSettings(data.settings, (key, value) => { window.noodle.save(key, value); saved.set('shade', settings.shade()); });
useSounds(() => settings.get('sounds'));
const activity = createActivity(data.activity, window.noodle.save);
const progress = createProgress(data, window.noodle.save, activity.record);
const places = createPlaces(data.places, window.noodle.save);
const recent = createRefs(data.recent, (list) => saved.set('recent', list), { newestFirst: true, limit: 12 });
const pins = createRefs(data.pins, (list) => saved.set('pins', list));
const modules = [];
let folder = await loadModules(modules);
readAllLectures(modules);
const ai = await window.noodle.aiStatus();
let { keys } = ai;
// Worked out once, so taking a key away never changes who answers by itself.
const startWith = assistant(settings.get('assistant'), keys, ai.mac);
const watchers = new Set();
const changed = () => watchers.forEach((fn) => fn());
const model = watchModel(window.noodle, ai.mac, changed);
// Who each message was sent to.
const sent = new WeakMap();

const connected = connect(window.noodle);
const replies = sure(connected);
const tutor = {
  ...model,
  listen: createListener(window.noodle),
  // Whoever answers also reads the handwriting, so it goes nowhere the question wouldn't.
  scan: createScanner(window.noodle, (picture, onText) => connected(tutor.who(), readRequest(picture), onText)),
  allow: window.noodle.listenAllow,
  who: () => settings.get('assistant') || startWith,
  setWho(who) { settings.set('assistant', who); changed(); },
  name: (who = tutor.who()) => NAMES[who],
  // Whether whoever answers can, not only the model.
  ready() { const who = tutor.who(); return who === 'mac' ? model.ready() : keys[who]; },
  hasKey: (who) => keys[who],
  hasModel: () => model.ready(),
  async setKey(who, key) {
    const result = await window.noodle.aiKey(who, key);
    if (result.ok) { keys = { ...keys, [who]: !!key.trim() }; changed(); }
    return result;
  },
  wake() { if (tutor.who() === 'mac' && tutor.ready()) window.noodle.aiWake(); },
  watch(fn) { watchers.add(fn); return () => watchers.delete(fn); },
  problem: (why, who = tutor.who()) => problem(why, who),
  askedOf: (turn) => sent.get(turn),
  chat: createChats((prompt, turns, onText) => {
    const who = tutor.who();
    sent.set(turns[turns.length - 1], who);
    const options = who === 'mac' ? { small: true, pictures: model.sees() } : {};
    return replies(who, request(prompt, turns, options), onText);
  }),
  openSettings: () => go({ view: 'settings', focus: 'key' }),
};

// One question to whoever answers, outside any conversation. The whole reply comes at the end.
function askOnce(body) {
  let text = '';
  const running = connected(tutor.who(), body, (more) => { text += more; });
  return { stop: running.stop, done: running.done.then((result) => ({ ...result, text })) };
}
// The words of pages, one after another.
const pagesOn = (ranges) => Promise.all(ranges.flatMap(({ file, pages: [from, to] }) => Array.from({ length: to - from + 1 }, (_, i) => pageText(file, from + i).catch(() => ''))));
tutor.another = createAnothers({ ask: askOnce, textOf: questionText, pagesOn, onMac: () => tutor.who() === 'mac' });
const exams = createExams({ saved, ask: askOnce, textOf: questionText });

const history = [{ view: 'menu' }];
const visited = new Map();
let screen = null;

// Reads the modules again after one was added, set up further or taken away.
async function reload() {
  folder = await loadModules(modules);
  readAllLectures(modules);
}

// For someone who keeps their modules in a git repo.
async function update() {
  const result = await window.noodle.modules.update();
  if (result.ok) { modules.forEach((m) => { forget(m.code); forgetFiles(m.code); }); await reload(); }
  return result;
}

const checked = createChecked(saved);
const setup = createSetup(window.noodle, {
  saved,
  fixed: (what) => checked.settle(what),
  async changed(code, carry) {
    forget(code);
    await reload();
    const mod = modules.find((m) => m.code === code);
    for (const move of carry) progress.carry(mod, move);
    // The page you are studying from stays as it is. Lists are drawn again so they show what's new.
    redraw();
  },
});

// Draws a list again without taking away what is being used on it. A note being typed, a button being pressed or an open
// answer comes first, and the list is drawn once it is left. A button that had the keyboard keeps it.
let owed = false;
let pressing = false;
function redraw() {
  owed = false;
  if (!['menu', 'module'].includes(shown.view) || history[history.length - 1] !== shown) return;
  const at = root.contains(document.activeElement) ? document.activeElement : null;
  owed = pressing || !!at?.matches('textarea, input, select') || !!root.querySelector('.question [data-open="true"]');
  if (owed) return;
  const name = (el) => `${el.className} ${el.getAttribute('aria-label') || el.textContent}`;
  const was = at && name(at);
  draw(true);
  if (was) [...root.querySelectorAll(at.tagName)].find((el) => name(el) === was)?.focus({ preventScroll: true });
}
// After what was pressed has had its turn.
const settled = () => setTimeout(() => { if (owed) redraw(); });
addEventListener('pointerdown', () => { pressing = true; }, true);
for (const over of ['pointerup', 'pointercancel']) addEventListener(over, () => { pressing = false; settled(); }, true);
addEventListener('focusout', settled);

// Noodle is often left open overnight. Days to an exam, the question of the day and today's square start again with the day.
let today = isoDay(new Date());
function newDay() {
  const now = isoDay(new Date());
  if (now !== today) { today = now; redraw(); }
}
addEventListener('focus', newDay);
setInterval(newDay, 60000);

function go(place, { replace = false } = {}) {
  if (replace) history.pop();
  // Once a module is made, Back skips the questions that made it.
  if (place.view === 'setup') while (history[history.length - 1]?.view === 'add') history.pop();
  // The main menu is the start, so there is nothing to go back to from it.
  if (place.view === 'menu') history.length = 0;
  if (place.view === 'module') place = modulePlace(place.mod);
  history.push(place);
  if (replace) draw(true); else move(place.view === 'menu' ? 'out' : 'in');
}

// A module comes back with the same topic open, scrolled to the same line.
function modulePlace(id) {
  if (!visited.has(id)) visited.set(id, { view: 'module', mod: id });
  const place = visited.get(id);
  delete place.folder;
  return place;
}

function back() {
  if (history.length === 1) return;
  const left = history.pop();
  if (left.view === 'study' && left.sub) openTopicOf(left);
  move('out');
}

// Back from a subtopic opens the topic it is in, which may not be the one you started from.
function openTopicOf({ mod, sub }) {
  const place = history[history.length - 1];
  if (place.view !== 'module') return;
  const topic = modules.find((m) => m.id === mod)?.subtopics.find((s) => s.id === sub)?.topic.id;
  if (topic && place.topic !== topic) { place.topic = topic; place.scroll = 0; }
}

// Study goes on top of its module, so Back leads somewhere familiar.
function openPlace({ mod, sub, file, q }) {
  history.push(modulePlace(mod.id));
  go({ view: 'study', mod: mod.id, sub: sub?.id, file, question: q?.id });
}

let shown = null;

// The lecture player is a view over the page, which would not move with it.
function move(kind) {
  if ([shown?.view, history[history.length - 1].view].includes('lecture')) draw(); else transition(kind, () => { draw(); screen.el.classList.add('moved'); });
}

// `within` is for moving between subtopics, where the bar at the top stays and only the pages change.
function draw(within = false) {
  if (shown && screen) shown.scroll = screen.el.scrollTop;
  screen?.destroy?.(history[history.length - 1]);
  if (!within) closePop();
  const from = shown;
  let place = history[history.length - 1];
  let mod = modules.find((m) => m.id === place.mod);
  // A module can be taken away, and a subtopic replaced, while they are somewhere to go back to.
  while (place.mod && (!mod || (place.sub && !mod.subtopics.some((s) => s.id === place.sub)))) {
    history.pop();
    if (!history.length) history.push({ view: 'menu' });
    place = history[history.length - 1];
    mod = modules.find((m) => m.id === place.mod);
  }
  // A lecture waits behind Settings. Going anywhere else from there closes it.
  if (from?.view === 'settings' && !['settings', 'lecture'].includes(place.view)) window.noodle.lectureClose();
  shown = place;
  const common = { modules, progress, settings, places, recent, pins, activity, saved, tutor, checked, exams, openPlace, go, back, folder, update, setup, reload, state: place, from };
  // What you have open is checked before the rest: a subtopic's quiz and answers, or the whole module's.
  if (['module', 'study'].includes(place.view)) setup.onMac.open(mod.code, place.sub);
  if (place.view === 'module') screen = { el: moduleView({ ...common, mod }) };
  else if (place.view === 'study') {
    screen = studyView({ ...common, mod, sub: mod.subtopics.find((s) => s.id === place.sub), file: place.file, question: place.question });
  } else if (place.view === 'lecture') screen = lectureView({ ...common, mod, id: place.lecture });
  else if (place.view === 'exam') screen = examView({ ...common, mod });
  else if (place.view === 'settings') screen = settingsView(common);
  else if (place.view === 'add') screen = addView(common);
  else if (place.view === 'setup') screen = setupView({ ...common, mod });
  else screen = menuView(common);
  // Only the first time. After that the subtopic opens where you left it.
  delete place.question;
  screen.el.classList.toggle('within', within);
  root.replaceChildren(screen.el);
  if (place.scroll) screen.el.scrollTop = place.scroll;
}

const ZOOM = { 'zoom-in': (z) => Math.min(2.5, z + 0.15), 'zoom-out': (z) => Math.max(0.5, z - 0.15), 'zoom-fit': () => 1 };

function command(name) {
  if (ZOOM[name]) {
    // Only for screens with pages on them.
    if (screen.commands && !screen.commands.zoom) return;
    settings.set('zoom', Math.round(ZOOM[name](settings.get('zoom')) * 100) / 100);
    screen.commands?.zoom();
  } else if (name === 'settings') { if (history[history.length - 1].view !== 'settings') go({ view: 'settings' }); }
  else if (name === 'menu') { if (history.length > 1) { history.length = 1; move('out'); } }
  // From the card over a lecture, which waits behind Settings until Back.
  else if (name === 'assistant') tutor.openSettings();
  else if (name === 'back') back();
  else if (name === 'paper') {
    settings.set('pages', settings.get('pages') === 'own' ? 'theme' : 'own');
    if (shown.view === 'settings') draw(true);
  }
  else screen.commands?.[name]?.();
}

window.noodle.onCommand(command);
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !e.defaultPrevented && !['INPUT', 'TEXTAREA'].includes(e.target.tagName)) back();
});

draw();

// Work on a module that was going on when Noodle closed goes on again, once the app has settled.
if (model.ready() && model.mac().match?.ready) setTimeout(() => setup.onMac.resume(saved.get('onMac')), 4000);
