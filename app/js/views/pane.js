import { h, icon, iconButton, leave } from '../dom.js';
import { createTabs, subtopicTabs, fileName } from '../tabs.js';
import { createViewer, pagePicture, pageText } from '../pdf.js';
import { bookOf } from '../book.js';
import { aboutPage } from '../tutor.js';
import { reveal } from '../widgets.js';
import { fromAnchor, toAnchor } from '../places.js';
import { hasFile } from '../refs.js';
import { pagesDoc, questionsDoc, fileDoc } from './documents.js';
import { quizDoc } from './quiz.js';
import { askBox } from './ask.js';

let openPicker = null;

// Closes the list of files, if it is open, and says which side it was on.
function closePicker() {
  if (!openPicker) return null;
  const { picker, away } = openPicker;
  openPicker = null;
  removeEventListener('pointerdown', away, true);
  removeEventListener('keydown', away, true);
  leave(picker);
  return picker.dataset.side;
}

// One side of the study view: a row of tabs and the document under it.
// `kept` is what state() gave last time, and onChange says there is something new to keep.
export function createPane({ mod, sub, progress, settings, active, file, kept = {}, tutor, onFocus, onAnswered, onChange, onOpen }) {
  const tabs = createTabs(sub ? subtopicTabs(sub) : [], active);
  if (file) tabs.openFile(file, fileName(mod, file));
  for (const f of kept.files || []) if (hasFile(mod, f)) tabs.openFile(f, fileName(mod, f));
  tabs.select(kept.active || active);
  const strip = h('div', { class: 'tabs', role: 'tablist' });
  const scroller = h('div', { class: 'scroller', tabindex: '0' });
  const dockInner = h('div', { class: 'dock' });
  const dock = reveal(false, dockInner);
  const askButton = iconButton('ask', 'Ask about this page', () => { asking = !asking; drawDock(true); });
  let asking = false;
  let asked = null;
  const el = h('section', { class: 'pane', onpointerdown: () => onFocus(pane), onfocusin: () => onFocus(pane) },
    h('div', { class: 'tab-row' }, strip, askButton, iconButton('plus', 'Open a file in a new tab', (e) => pick(e.currentTarget))), h('div', { class: 'sheet-area' }, scroller), dock);
  const places = new Map(Object.entries(kept.scroll || {}));
  const openAnswers = new Set(kept.answers || []);
  // The tab whose pages are on screen. Until they are, the scroll position means nothing.
  let shown = null;
  let viewer = null;
  let turn = 0;

  const openFile = (path, page) => { onOpen(path); remember(); tabs.openFile(path, fileName(mod, path), page); draw(true); };
  const boxes = () => {
    const zero = scroller.getBoundingClientRect().top - scroller.scrollTop;
    return [...scroller.querySelectorAll('.doc > .sheet, .question, .quiz-question')].map((x) => { const b = x.getBoundingClientRect(); return { top: b.top - zero, height: b.height }; });
  };
  const remember = () => { if (shown && scroller.isConnected && scroller.clientHeight) places.set(shown, toAnchor(boxes(), scroller.scrollTop)); };
  let timer = null;
  scroller.addEventListener('scroll', () => { if (shown && !timer) timer = setTimeout(() => { timer = null; onChange(); }, 400); });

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
    shown = null;
    const tab = tabs.active();
    drawTabs(fresh);
    drawDock();
    scroller.firstElementChild?.destroy?.();
    viewer?.destroy();
    viewer = createViewer(scroller);
    const doc = tab.kind === 'questions' ? await questionsDoc(viewer, mod, sub, progress, { onAnswered, openAnswers, onChange, tutor })
      : tab.kind === 'quiz' ? await quizDoc(mod, sub, { onAnswered })
      : tab.kind === 'file' ? await fileDoc(viewer, mod, tab.file, scroller)
        : pagesDoc(viewer, mod, sub[tab.kind], openFile);
    if (mine !== turn) return;
    scroller.replaceChildren(doc);
    zoom();
    if (tab.page) {
      scroller.querySelectorAll('.sheet')[tab.page - 1]?.scrollIntoView();
      tab.page = undefined;
    } else scroller.scrollTop = fromAnchor(boxes(), places.get(tab.id));
    shown = tab.id;
    onChange();
  }

  // Under the pages, for asking about the one on screen. Questions have their own.
  function drawDock(focus = false) {
    const tab = tabs.active();
    const pages = ['notes', 'textbook', 'file'].includes(tab.kind);
    const open = pages && asking;
    askButton.hidden = !pages;
    askButton.setAttribute('aria-expanded', String(open));
    if (open && asked?.tab !== tab.id) {
      asked?.box.destroy();
      asked = { tab: tab.id, box: askBox({ tutor, key: `${mod.id}/${sub?.id || ''}/${tab.id}`, prompt: 'page', about: () => reading(tab) }) };
      dockInner.replaceChildren(asked.box.el);
    }
    dock.show(open);
    if (open && focus) asked.box.focus();
  }

  // The page on screen, named by the number printed on it when we know that.
  async function reading(tab) {
    const at = viewer.current();
    const label = `Page ${at.page - (bookOf(mod, at.file)?.offset || 0)}`;
    const [picture, before, text, after] = await Promise.all([pagePicture(at.file, at.page), ...[-1, 0, 1].map((n) => pageText(at.file, at.page + n))]);
    return aboutPage(mod, sub, { name: tab.kind === 'file' ? tab.name : `${tab.name}, ${fileName(mod, at.file)}`, label, file: at.file, page: at.page, picture, before, text, after });
  }

  // Highlighting part of a page asks about that part.
  scroller.addEventListener('pointerup', () => setTimeout(() => {
    if (!asking || !asked) return;
    const picked = getSelection();
    asked.box.quote(scroller.contains(picked.anchorNode) ? picked.toString().replace(/\s+/g, ' ').trim().slice(0, 600) : '');
  }));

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
      if (e.type === 'keydown') { e.stopPropagation(); button.focus(); }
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
    // Moving a pane on the page loses its scroll position.
    restore() { if (shown) scroller.scrollTop = fromAnchor(boxes(), places.get(shown)); },
    state() {
      remember();
      return { files: tabs.list().filter((t) => t.kind === 'file').map((t) => t.file), active: tabs.active()?.id, scroll: Object.fromEntries(places), answers: [...openAnswers] };
    },
    closeTab: () => close(tabs.active().id),
    // The page you were on stays put while they all change size.
    zoom() { remember(); zoom(); pane.restore(); viewer?.redraw(); },
    // Questions can be open on both sides, so a tick on one shows on the other.
    sync: () => scroller.firstElementChild?.sync?.(),
    destroy() { turn += 1; shown = null; clearTimeout(timer); asked?.box.destroy(); scroller.firstElementChild?.destroy?.(); viewer?.destroy(); closePicker(); },
  };
  return pane;
}
