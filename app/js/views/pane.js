import { h, icon, iconButton } from '../dom.js';
import { createTabs, subtopicTabs, fileName } from '../tabs.js';
import { createViewer } from '../pdf.js';
import { pagesDoc, questionsDoc, fileDoc } from './documents.js';

let openPicker = null;

// Closes the list of files, if it is open, and says which side it was on.
function closePicker() {
  if (!openPicker) return null;
  const { picker, away } = openPicker;
  openPicker = null;
  removeEventListener('pointerdown', away, true);
  removeEventListener('keydown', away, true);
  picker.remove();
  return picker.dataset.side;
}

// One side of the study view: a row of tabs and the document under it.
export function createPane({ mod, sub, progress, settings, active, file, onFocus, onAnswered }) {
  const tabs = createTabs(sub ? subtopicTabs(sub) : [], active);
  if (file) tabs.openFile(file, fileName(mod, file));
  const strip = h('div', { class: 'tabs', role: 'tablist' });
  const scroller = h('div', { class: 'scroller', tabindex: '0' });
  const el = h('section', { class: 'pane', onpointerdown: () => onFocus(pane), onfocusin: () => onFocus(pane) },
    h('div', { class: 'tab-row' }, strip, iconButton('plus', 'Open a file in a new tab', (e) => pick(e.currentTarget))), h('div', { class: 'sheet-area' }, scroller));
  const places = new Map();
  let viewer = null;
  let turn = 0;

  const openFile = (path, page) => { remember(); tabs.openFile(path, fileName(mod, path), page); draw(true); };
  const remember = () => { const t = tabs.active(); if (t) places.set(t.id, scroller.scrollTop / Math.max(1, scroller.scrollHeight)); };

  function drawTabs(fresh) {
    const now = tabs.active();
    strip.replaceChildren(...tabs.list().map((t) => h('div', { class: `tab${t === now && fresh && t.kind === 'file' ? ' fresh' : ''}`, 'data-on': String(t === now) },
      h('button', { type: 'button', role: 'tab', 'aria-selected': String(t === now), onclick: () => { remember(); tabs.select(t.id); draw(); } },
        t.name, t.count !== undefined && h('span', { class: 'soft num' }, String(t.count))),
      t.kind === 'file' && tabs.list().length > 1 && h('button', { type: 'button', class: 'tab-close', 'aria-label': `Close ${t.name}`, onclick: () => close(t.id) }, icon('close', 12)))));
    strip.querySelector('[data-on="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  async function draw(fresh = false) {
    const mine = ++turn;
    const tab = tabs.active();
    drawTabs(fresh);
    viewer?.destroy();
    viewer = createViewer(scroller);
    const doc = tab.kind === 'questions' ? questionsDoc(viewer, mod, sub, progress, onAnswered)
      : tab.kind === 'file' ? await fileDoc(viewer, mod, tab.file, scroller)
        : pagesDoc(viewer, mod, sub[tab.kind], openFile);
    if (mine !== turn) return;
    scroller.replaceChildren(doc);
    zoom();
    if (tab.page) {
      scroller.querySelectorAll('.sheet')[tab.page - 1]?.scrollIntoView();
      tab.page = undefined;
    } else scroller.scrollTop = (places.get(tab.id) || 0) * scroller.scrollHeight;
  }

  function close(id) {
    remember();
    if (tabs.close(id)) { places.delete(id); draw(); return true; }
    return false;
  }

  // The list of every file in the module, under the plus button.
  function pick(button) {
    const old = closePicker();
    if (old === el.dataset.side) return;
    const picker = h('div', { class: 'picker', 'data-side': el.dataset.side }, mod.files.map((folder) => h('div', {}, h('p', { class: 'soft' }, folder.name),
      folder.files.map((f) => h('button', { type: 'button', onclick: () => { closePicker(); openFile(f.file); } }, f.name)))));
    const box = button.getBoundingClientRect();
    picker.style.top = `${box.bottom + 6}px`;
    picker.style.right = `${Math.max(12, window.innerWidth - box.right)}px`;
    document.body.append(picker);
    picker.querySelector('button')?.focus();
    const away = (e) => {
      if (e.type === 'keydown' ? e.key !== 'Escape' : picker.contains(e.target) || button.contains(e.target)) return;
      // Escape only closes the list. A click closes it and still does what it was meant to.
      if (e.type === 'keydown') e.stopPropagation();
      closePicker();
    };
    addEventListener('pointerdown', away, true);
    addEventListener('keydown', away, true);
    openPicker = { picker, away };
  }

  function zoom() {
    scroller.style.setProperty('--zoom', settings.get('zoom'));
  }

  const pane = {
    el, draw, openFile,
    closeTab: () => close(tabs.active().id),
    zoom() { zoom(); viewer?.redraw(); },
    // Questions can be open on both sides, so a tick on one shows on the other.
    sync: () => scroller.firstElementChild?.sync?.(),
    destroy() { turn += 1; viewer?.destroy(); closePicker(); },
  };
  return pane;
}
