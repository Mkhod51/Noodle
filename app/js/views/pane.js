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
// `at` is a question to open at, instead of where you were.
export function createPane({ mod, sub, progress, settings, active, file, at, kept = {}, tutor, checked, onFocus, onAnswered, onChange, onOpen, onChat }) {
  const tabs = createTabs(sub ? subtopicTabs(sub) : [], active);
  if (file) tabs.openFile(file, fileName(mod, file));
  for (const f of kept.files || []) if (hasFile(mod, f)) tabs.openFile(f, fileName(mod, f));
  tabs.select(at ? 'questions' : kept.active || active);
  const strip = h('div', { class: 'tabs', role: 'tablist' });
  const scroller = h('div', { class: 'scroller', tabindex: '0' });
  const dockInner = h('div', { class: 'dock' });
  const handle = h('div', { class: 'handle chat-handle', role: 'separator', 'aria-orientation': 'vertical', 'aria-label': 'Resize the chat', tabindex: '0' }, h('span'));
  const dock = reveal(false, handle, dockInner);
  dock.classList.add('dock-fold');
  // Pressing it leaves the cursor in the text box, if that is where it was.
  const moveButton = iconButton('chatSide', 'Move the chat to the side', () => { settings.set('chat', settings.get('chat') === 'side' ? 'bottom' : 'side'); onChat(); }, { onpointerdown: (e) => e.preventDefault() });
  moveButton.classList.add('chat-move');
  const askButton = iconButton('ask', 'Ask about this page', () => { asking = !asking; drawDock(true); });
  let asking = false;
  let asked = null;
  const el = h('section', { class: 'pane', onpointerdown: () => onFocus(pane), onfocusin: () => onFocus(pane) },
    h('div', { class: 'tab-row' }, strip, moveButton, askButton, iconButton('plus', 'Open a file in a new tab', (e) => pick(e.currentTarget))));
  const body = h('div', { class: 'pane-body' }, h('div', { class: 'sheet-area' }, scroller), dock);
  el.append(body);
  const places = new Map(Object.entries(kept.scroll || {}));
  if (at) places.set('questions', [sub.questions.indexOf(at), 0]);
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
  // While the chat changes the room the pages have, the line at the top of them stays at the top. The line is
  // remembered until you scroll, so it comes back even if the end of the pages was in the way in between.
  let line = null;
  let holding = 0;
  const hold = () => {
    if (!shown || !scroller.clientHeight) return;
    const moved = !line || Math.abs(scroller.scrollTop - line.y) > 1 || scroller.clientWidth !== line.width;
    if (moved) line = { anchor: toAnchor(boxes(), scroller.scrollTop), y: scroller.scrollTop, width: scroller.clientWidth };
    clearTimeout(holding);
    holding = setTimeout(() => { holding = 0; }, 400);
  };
  const resized = new ResizeObserver(() => {
    if (!holding || !line || !shown) return;
    scroller.scrollTop = fromAnchor(boxes(), line.anchor);
    Object.assign(line, { y: scroller.scrollTop, width: scroller.clientWidth });
  });
  resized.observe(scroller);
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
    line = null;
    holding = 0;
    const tab = tabs.active();
    drawTabs(fresh);
    drawDock();
    scroller.firstElementChild?.destroy?.();
    viewer?.destroy();
    viewer = createViewer(scroller);
    const doc = tab.kind === 'questions' ? await questionsDoc(viewer, mod, sub, progress, { onAnswered, openAnswers, onChange, tutor, checked })
      : tab.kind === 'quiz' ? await quizDoc(mod, sub, { onAnswered, tutor, checked })
      : tab.kind === 'file' ? await fileDoc(viewer, mod, tab.file, scroller)
        : pagesDoc(viewer, mod, sub[tab.kind], openFile);
    // Another tab was chosen while this one was being made.
    if (mine !== turn) { doc.destroy?.(); return; }
    scroller.replaceChildren(doc);
    zoom();
    if (tab.page) {
      scroller.querySelectorAll('.sheet')[tab.page - 1]?.scrollIntoView();
      tab.page = undefined;
    } else scroller.scrollTop = fromAnchor(boxes(), places.get(tab.id));
    shown = tab.id;
    // The chat may still be sliding open or shut for this tab.
    hold();
    onChange();
  }

  // Under or beside the pages, for asking about the one on screen. Questions have their own.
  function drawDock(focus = false) {
    const tab = tabs.active();
    const pages = ['notes', 'textbook', 'file'].includes(tab.kind);
    const open = pages && asking;
    askButton.hidden = !pages;
    moveButton.hidden = !open;
    askButton.setAttribute('aria-expanded', String(open));
    if (open && asked?.tab !== tab.id) {
      asked?.box.destroy();
      asked = {
        tab: tab.id,
        box: askBox({
          tutor,
          key: `${mod.id}/${sub?.id || ''}/${tab.id}`,
          prompt: 'page',
          hints: () => [mod.name, sub?.topic?.name, sub?.name, tab.name, ...mod.topics.map((t) => t.name)],
          about: () => reading(tab),
        }),
      };
      dockInner.replaceChildren(asked.box.el);
    }
    hold();
    dock.show(open);
    if (open && focus) asked.box.focus();
  }

  // Puts the chat where the setting says. Only attributes change, so nothing in it is built again.
  // A narrow pane keeps it underneath, which ask.css sees to.
  function placeChat() {
    const side = settings.get('chat') === 'side';
    const stay = asked?.box.keepPlace();
    hold();
    body.classList.add('still');
    el.dataset.chat = side ? 'side' : 'bottom';
    el.style.setProperty('--chat', settings.get('chatWidth'));
    const label = `Move the chat to the ${side ? 'bottom' : 'side'}`;
    moveButton.title = label;
    moveButton.setAttribute('aria-label', label);
    moveButton.replaceChildren(icon(side ? 'chatBottom' : 'chatSide'));
    // Lays it out while nothing can slide.
    body.offsetWidth;
    body.classList.remove('still');
    stay?.();
  }

  // Dragging the gap beside the chat, as between the two sides. Widths are percent of the pane.
  const limit = (v) => Math.min(60, Math.max(25, 24000 / body.clientWidth, v));
  const width = () => (dockInner.offsetWidth / body.clientWidth) * 100;
  const resize = (v) => { settings.set('chatWidth', Math.round(v * 10) / 10); onChat(); };
  let dragging = null;
  handle.addEventListener('pointerdown', (e) => {
    dragging = { right: body.getBoundingClientRect().right, to: null };
    handle.setPointerCapture(e.pointerId);
    body.classList.add('dragging', 'still');
  });
  handle.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    hold();
    dragging.to = limit(((dragging.right - e.clientX - handle.offsetWidth / 2) / body.clientWidth) * 100);
    el.style.setProperty('--chat', dragging.to);
  });
  const drop = () => {
    if (!dragging) return;
    const { to } = dragging;
    dragging = null;
    body.classList.remove('dragging', 'still');
    if (to !== null) resize(to);
  };
  handle.addEventListener('pointerup', drop);
  handle.addEventListener('pointercancel', drop);
  handle.addEventListener('dblclick', () => resize(38));
  handle.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: 3, ArrowRight: -3 }[e.key];
    if (step) { e.preventDefault(); resize(limit(width() + step)); }
  });
  placeChat();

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
    el, draw, openFile, placeChat,
    // Moving a pane loses the chat's place too. Call it before, then call what it returns.
    keepChat: () => asked?.box.keepPlace(),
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
    destroy() { turn += 1; shown = null; clearTimeout(timer); clearTimeout(holding); resized.disconnect(); asked?.box.destroy(); scroller.firstElementChild?.destroy?.(); viewer?.destroy(); closePicker(); },
  };
  return pane;
}
