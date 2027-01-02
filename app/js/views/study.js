import { answerKey, quizKey } from '../checked.js';
import { h, icon, iconButton } from '../dom.js';
import { mark } from '../motion.js';
import { closePop, progressPop } from './pop.js';
import { confidencePicker, pinButton, skipButton } from '../widgets.js';
import { neighbour } from '../modules.js';
import { fileName } from '../tabs.js';
import { play } from '../sound.js';
import { hasQuiz } from '../quiz.js';
import { createPane } from './pane.js';

const LIMIT = (v) => Math.min(75, Math.max(25, v));

// Study: two sides, each with its own tabs. `sub` is a subtopic, or `file` is a single file on its own.
// `question` is the id of one to open at.
export function studyView({ mod, sub, file, question, progress, settings, places, recent, pins, tutor, checked, go, back, state }) {
  const place = { mod, sub, file };
  const title = sub ? sub.name : fileName(mod, file);
  const move = (step) => {
    const to = sub && neighbour(mod, sub, step);
    if (to) go({ view: 'study', mod: mod.id, sub: to.id, step }, { replace: true });
  };
  // What is checked while this is open stays checked when a tab is drawn again.
  const stopChecks = sub && checked?.watch((e) => {
    if (e.key === quizKey(mod, sub)) sub.unchecked = false;
    for (const q of sub.questions) if (e.key === answerKey(mod, q)) q.unchecked = false;
  });
  let focused = null;
  const panes = [];
  const common = { mod, sub, progress, settings, tutor, checked, onFocus: (p) => { focused = p; }, onAnswered: () => panes.forEach((p) => p.sync()), onChat: () => panes.forEach((p) => p.placeChat()), onChange: () => keep(), onOpen: (path) => recent.add({ mod, file: path }) };
  const where = { sub, file };
  const kept = places.sides(mod, where);
  // A side that isn't on screen keeps what it had.
  const keep = () => places.keep(mod, where, panes.map((p) => p.state()));

  const done = sub && h('button', { type: 'button', class: 'btn primary done' }, icon('check', 14), h('span'));
  const drawDone = () => {
    if (!done) return;
    const on = progress.isDone(mod, sub);
    done.lastChild.textContent = on ? 'Done' : 'Mark done';
    done.dataset.on = String(on);
    done.title = on ? 'Press again to undo' : '';
  };
  done?.addEventListener('click', () => {
    const now = progress.toggleDone(mod, sub);
    drawDone();
    skip.show();
    if (!now) { clearTimeout(leaving); closePop(); play('untick'); return; }
    const after = neighbour(mod, sub, 1);
    progressPop({ mod, progress, next: settings.get('after') === 'next' ? null : after, open: () => move(1) });
    // Long enough to see the button change before the page does.
    if (settings.get('after') === 'next' && after) leaving = setTimeout(() => move(1), 650);
  });
  let leaving = null;
  drawDone();
  const skip = sub && skipButton(progress, mod, sub, () => {});

  const area = h('div', { class: 'split' });
  const splitButton = iconButton('split', 'One side or two', () => toggleSplit());
  const header = h('header', { class: 'topbar study-bar drag' },
    iconButton('left', 'Back', back),
    h('div', { class: 'study-title' }, mark(h('strong', {}, title), 'title'), h('span', { class: 'soft' }, sub ? sub.topic.name : mod.code)),
    h('span', { class: 'fill' }),
    sub && confidencePicker(progress.confidence(mod, sub), (n) => progress.setConfidence(mod, sub, n)),
    pinButton(pins, place),
    splitButton,
    skip,
    sub && h('span', { class: 'pair' }, iconButton('left', 'Previous subtopic', () => move(-1), { disabled: !neighbour(mod, sub, -1) }),
      iconButton('right', 'Next subtopic', () => move(1), { disabled: !neighbour(mod, sub, 1) })),
    done);

  const handle = h('div', { class: 'handle', role: 'separator', 'aria-orientation': 'vertical', 'aria-label': 'Resize the two sides', tabindex: '0' }, h('span'));
  const size = () => area.style.setProperty('--left', `${settings.get('split')}%`);
  let dragging = null;
  handle.addEventListener('pointerdown', (e) => { dragging = area.getBoundingClientRect(); handle.setPointerCapture(e.pointerId); area.classList.add('dragging'); });
  handle.addEventListener('pointermove', (e) => { if (dragging) area.style.setProperty('--left', `${LIMIT(((e.clientX - dragging.left) / dragging.width) * 100)}%`); });
  const drop = () => {
    if (!dragging) return;
    dragging = null;
    area.classList.remove('dragging');
    settings.set('split', parseFloat(area.style.getPropertyValue('--left')));
  };
  handle.addEventListener('pointerup', drop);
  handle.addEventListener('pointercancel', drop);
  handle.addEventListener('dblclick', () => { settings.set('split', 50); size(); });
  handle.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: -3, ArrowRight: 3 }[e.key];
    if (step) { settings.set('split', LIMIT(settings.get('split') + step)); size(); }
  });

  function layout() {
    const two = settings.get('two') && !!sub;
    splitButton.hidden = !sub;
    area.classList.toggle('two', two);
    area.replaceChildren(...(two ? [panes[0].el, handle, panes[1].el] : [panes[0].el]));
    size();
    if (two) panes[1].draw();
  }

  function toggleSplit() {
    if (!sub) return;
    panes.forEach((p) => p.state());
    const chats = panes.map((p) => p.keepChat());
    settings.set('two', !settings.get('two'));
    layout();
    panes[0].restore();
    chats.forEach((stay) => stay?.());
  }

  // Which way you are going through the module, so the pages come in from that side.
  const el = h('div', { class: 'study', 'data-step': state.step || null }, header);
  // Reading on the left and questions on the right, unless there is nothing to read.
  // A question opens on the right, or on the only side showing.
  const at = sub?.questions.find((q) => q.id === question);
  const right = settings.get('two');
  panes.push(createPane({ ...common, file, at: right ? null : at, kept: kept[0], active: sub?.textbook.length && !sub.notes.length ? 'textbook' : 'notes' }));
  if (sub) panes.push(createPane({ ...common, at: right ? at : null, kept: kept[1], active: sub.questions.length || !hasQuiz(sub) ? 'questions' : 'quiz' }));
  panes.forEach((p, i) => { p.el.dataset.side = i; });
  focused = panes[0];
  places.visit(mod, where);
  recent.add(place);
  el.append(area);
  layout();
  panes[0].draw();

  return {
    el,
    destroy() {
      stopChecks?.();
      clearTimeout(leaving);
      if (panes.length) keep();
      panes.forEach((p) => p.destroy());
    },
    commands: {
      next: () => move(1),
      previous: () => move(-1),
      split: toggleSplit,
      'close-tab': () => focused?.closeTab(),
      zoom: () => panes.forEach((p) => p.zoom()),
    },
  };
}
