// The assistant's card over a lecture. It is a page of its own, in a view that floats above the player.
// It never saves anything: the app's page has its own copy of what is saved.
import { h, icon, iconButton } from './dom.js';
import { createSettings } from './settings.js';
import { watchModel } from './model.js';
import { connect, createChats } from './chat.js';
import { sure } from './sure.js';
import { createListener } from './listen.js';
import { NAMES, aboutLecture, problem, request } from './tutor.js';
import { askBox } from './views/ask.js';

const { noodle } = window;
const page = document.body;
const [data, ai, { about = {}, chat: kept }] = await Promise.all([noodle.load(), noodle.aiStatus(), noodle.lectureAbout()]);
createSettings(data.settings, () => {});

const watchers = new Set();
const model = watchModel(noodle, ai.mac, () => watchers.forEach((fn) => fn()));
const replies = sure(connect(noodle));

// The same as the app's own, except that it is always the model on this Mac, whoever the student has chosen for the
// rest. main/asking.cjs makes sure of that too.
const tutor = {
  ...model,
  listen: createListener(noodle),
  allow: noodle.listenAllow,
  who: () => 'mac',
  name: () => NAMES.mac,
  wake() { if (model.ready()) noodle.aiWake(); },
  watch(fn) { watchers.add(fn); return () => watchers.delete(fn); },
  problem: (why) => problem(why, 'mac'),
  askedOf: () => 'mac',
  chat: createChats((prompt, turns, onText) => replies('mac', request(prompt, turns, { small: true, pictures: model.sees() }), onText)),
  openSettings: () => noodle.lectureSettings(),
};

const chat = tutor.chat('lecture');
restore(kept);
chat.watch(keep);
// Typing alone tells nobody, and a half-typed question should be there again too.
page.addEventListener('input', keep);

// This page goes when the lecture closes, so the main process holds on to the conversation while the app runs.
// Only the words: every question brings its own picture and transcript, so the old ones are no use.
let keeping = null;
function keep() {
  keeping ||= setTimeout(() => {
    keeping = null;
    const turns = chat.turns.map(({ role, kind, text, label, cut, who }) => ({ role, kind, text, label, cut, who }));
    noodle.lectureKeep({ turns, draft: chat.draft });
  }, 300);
}

function restore(saved) {
  if (!saved) return;
  const turns = saved.turns.map((t) => ({ quote: '', ...t, about: t.label && { id: t.label, label: t.label } }));
  chat.draft = saved.draft;
  // The lecture was closed before the reply had finished, or even begun.
  const last = turns[turns.length - 1];
  if (last?.role === 'model' && !last.who) {
    if (last.text) Object.assign(last, { cut: 'stopped', who: 'mac' });
    else {
      const [asked] = turns.splice(-2);
      chat.draft ||= asked.text;
    }
  }
  chat.turns = turns;
}

// The lecture as it is now. The student's question chooses which parts of the transcript go with it.
async function moment(asked) {
  const now = await noodle.lectureNow();
  if (!now.ok) throw new Error(now.why);
  hear(now);
  const earlier = chat.turns.filter((t) => t.role === 'user').at(-2)?.text;
  return aboutLecture(about, now, asked, earlier);
}

function hear({ cues }) {
  box?.notice(cues ? '' : model.sees() ? 'This lecture has no transcript, so it can only go by the slide.' : 'This lecture has no transcript, and the model can’t see the slide yet, so it only knows the topic.');
}

let box = null;
const top = h('header', { class: 'card-top' }, h('strong', {}, 'Ask'), h('span', { class: 'fill' }),
  iconButton('close', 'Close', () => noodle.lectureCard({ open: false })));
const card = h('section', { class: 'card', 'aria-label': 'Ask about this lecture' }, top,
  ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'].map((edge) => {
    const el = h('div', { class: `edge edge-${edge}` });
    draggable(el, { kind: 'resize', edge });
    return el;
  }));
const pill = h('button', { type: 'button', class: 'pill', title: 'Ask about this lecture' }, icon('ask', 15), 'Ask');
page.append(pill, card);
draggable(top, { kind: 'move' });

// A press that turned into a drag also ends in a click, which shouldn't open it.
const wasDragged = draggable(pill, { kind: 'move' });
pill.addEventListener('click', () => { if (!wasDragged()) noodle.lectureCard({ open: true }); });

// Tells the main process how far the pointer has gone since it went down, at most once a frame.
// The view moves under the pointer, so only its place on the screen means anything.
function draggable(el, what) {
  const least = 4;
  let from = null;
  let far = false;
  let frame = 0;
  let last = { dx: 0, dy: 0 };
  // Moving the card leaves the cursor in the text box.
  el.addEventListener('mousedown', (e) => { if (!e.target.closest('button')) e.preventDefault(); });
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || (el !== e.target.closest('button') && e.target.closest('button'))) return;
    from = { x: e.screenX, y: e.screenY };
    far = false;
    last = { dx: 0, dy: 0 };
    el.setPointerCapture(e.pointerId);
  });
  el.addEventListener('pointermove', (e) => {
    if (!from) return;
    last = { dx: e.screenX - from.x, dy: e.screenY - from.y };
    if (!far && Math.hypot(last.dx, last.dy) < least) return;
    far = true;
    page.classList.toggle('moving', what.kind === 'move');
    frame ||= requestAnimationFrame(() => { frame = 0; noodle.lectureDrag({ ...what, ...last, end: false }); });
  });
  const drop = () => {
    if (!from) return;
    from = null;
    cancelAnimationFrame(frame);
    frame = 0;
    page.classList.remove('moving');
    if (far) noodle.lectureDrag({ ...what, ...last, end: true });
  };
  for (const end of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(end, drop);
  return () => { const was = far; far = false; return was; };
}

// The view is as big as the pill or as big as the card, and changes a moment after this page hears that it will.
// What is shown fades out in between, and the other appears once there is room for it, so neither is ever seen stretched.
let open = false;
const PILL_WIDTH = 200;
function show() {
  const size = innerWidth < PILL_WIDTH ? 'pill' : 'card';
  if ((size === 'card') !== open) { page.dataset.leaving = ''; return; }
  delete page.dataset.leaving;
  if (page.dataset.shown === size) return;
  page.dataset.shown = size;
  if (open) { box.focus(); box.toEnd(); }
}

function build() {
  box = askBox({ tutor, key: 'lecture', prompt: 'lecture', hints: () => [about.module, about.title, about.topics], about: moment });
  top.lastChild.before(box.over);
  top.after(box.el);
}

function change(now) {
  if (now.open === open) return;
  open = now.open;
  if (open) {
    if (!box) build(); else tutor.wake();
    // Fetches the transcript before it is needed, and says if there isn't one.
    noodle.lectureNow().then((moment) => { if (moment.ok) hear(moment); });
  }
  show();
}

noodle.onLectureCard(change);
addEventListener('resize', show);
// It may have been opened before this page was listening.
change({ open: !!(await noodle.lectureAbout()).open });
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || e.isComposing || !open) return;
  e.preventDefault();
  e.stopPropagation();
  noodle.lectureCard({ open: false });
}, true);
