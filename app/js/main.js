import { loadModules } from './modules.js';
import { createProgress } from './progress.js';
import { createSettings } from './settings.js';
import { toast } from './dom.js';
import { menuView } from './views/menu.js';
import { moduleView } from './views/module.js';
import { studyView } from './views/study.js';
import { settingsView } from './views/settings.js';

const root = document.getElementById('app');
const saved = await window.noodle.load();
const settings = createSettings(saved.settings, window.noodle.save);
const progress = createProgress(saved, window.noodle.save);
const modules = await loadModules();
let assets = await window.noodle.assetsStatus();

const history = [{ view: 'menu' }];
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
  history.push(place);
  draw();
}

function back() {
  if (history.length > 1) history.pop();
  draw();
}

function draw() {
  screen?.destroy?.();
  const place = history[history.length - 1];
  const mod = modules.find((m) => m.id === place.mod);
  const common = { modules, progress, settings, go, back, assets, install, state: place };
  if (place.view === 'module') screen = { el: moduleView({ ...common, mod }) };
  else if (place.view === 'study') screen = studyView({ ...common, mod, sub: mod.subtopics.find((s) => s.id === place.sub), file: place.file });
  else if (place.view === 'settings') screen = { el: settingsView(common) };
  else screen = { el: menuView(common) };
  root.replaceChildren(screen.el);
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
  if (e.key === 'Escape' && !e.defaultPrevented && e.target.tagName !== 'INPUT') back();
});

draw();
