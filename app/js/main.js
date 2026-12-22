import { loadModules } from './modules.js';
import { createProgress } from './progress.js';
import { createActivity } from './activity.js';
import { createPlaces } from './places.js';
import { createRefs } from './refs.js';
import { createSettings } from './settings.js';
import { toast } from './dom.js';
import { menuView } from './views/menu.js';
import { moduleView } from './views/module.js';
import { studyView } from './views/study.js';
import { settingsView } from './views/settings.js';

const root = document.getElementById('app');
const data = await window.noodle.load();
const saved = {
  get: (key) => data[key],
  set(key, value) { data[key] = value; window.noodle.save(key, value); },
};
const settings = createSettings(data.settings, window.noodle.save);
const activity = createActivity(data.activity, window.noodle.save);
const progress = createProgress(data, window.noodle.save, activity.record);
const places = createPlaces(data.places, window.noodle.save);
const recent = createRefs(data.recent, (list) => saved.set('recent', list), { newestFirst: true, limit: 12 });
const pins = createRefs(data.pins, (list) => saved.set('pins', list));
const modules = await loadModules();
let assets = await window.noodle.assetsStatus();

const history = [{ view: 'menu' }];
const visited = new Map();
let screen = null;

async function install() {
  const result = await window.noodle.assetsInstall();
  const before = assets.ready;
  assets = await window.noodle.assetsStatus();
  if (result.ok && !before) { toast('Course files are ready'); draw(); }
  return result;
}

function go(place, { replace = false } = {}) {
  if (replace) history.pop();
  // The main menu is the start, so there is nothing to go back to from it.
  if (place.view === 'menu') history.length = 0;
  // A module comes back with the same topic open, scrolled to the same line.
  if (place.view === 'module' && !place.folder && !replace) {
    place = visited.get(place.mod) || place;
    visited.set(place.mod, place);
  }
  history.push(place);
  draw();
}

function back() {
  const left = history.length > 1 ? history.pop() : null;
  if (left?.view === 'study' && left.sub) openTopicOf(left);
  draw();
}

// Back from a subtopic opens the topic it is in, which may not be the one you started from.
function openTopicOf({ mod, sub }) {
  const place = history[history.length - 1];
  if (place.view !== 'module') return;
  const topic = modules.find((m) => m.id === mod).subtopics.find((s) => s.id === sub).topic.id;
  if (place.topic !== topic) { place.topic = topic; place.scroll = 0; }
}

// Study goes on top of its module, so Back leads somewhere familiar.
function openPlace({ mod, sub, file }) {
  if (!visited.has(mod.id)) visited.set(mod.id, { view: 'module', mod: mod.id });
  history.push(visited.get(mod.id));
  go({ view: 'study', mod: mod.id, sub: sub?.id, file });
}

let shown = null;

function draw() {
  if (shown && screen) shown.scroll = screen.el.scrollTop;
  screen?.destroy?.();
  const place = history[history.length - 1];
  shown = place;
  const mod = modules.find((m) => m.id === place.mod);
  const common = { modules, progress, settings, places, recent, pins, activity, saved, resume: () => openPlace(places.last(modules)), go, back, assets, install, state: place };
  if (place.view === 'module') screen = { el: moduleView({ ...common, mod }) };
  else if (place.view === 'study') screen = studyView({ ...common, mod, sub: mod.subtopics.find((s) => s.id === place.sub), file: place.file });
  else if (place.view === 'settings') screen = { el: settingsView(common) };
  else screen = { el: menuView(common) };
  root.replaceChildren(screen.el);
  if (place.scroll) screen.el.scrollTop = place.scroll;
}

const ZOOM = { 'zoom-in': (z) => Math.min(2.5, z + 0.15), 'zoom-out': (z) => Math.max(0.5, z - 0.15), 'zoom-fit': () => 1 };

function command(name) {
  if (ZOOM[name]) {
    settings.set('zoom', Math.round(ZOOM[name](settings.get('zoom')) * 100) / 100);
    screen.commands?.zoom();
  } else if (name === 'settings') { if (history[history.length - 1].view !== 'settings') go({ view: 'settings' }); }
  else if (name === 'menu') { history.length = 1; draw(); }
  else if (name === 'back') back();
  else screen.commands?.[name]?.();
}

window.noodle.onCommand(command);
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !e.defaultPrevented && !['INPUT', 'TEXTAREA'].includes(e.target.tagName)) back();
});

draw();
