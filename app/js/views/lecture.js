import { h, iconButton } from '../dom.js';
import { lectureName, lessonOf, loadLectures, nextTo } from '../lectures.js';
import { toInlineHtml } from '../markdown.js';

// Only one lecture is ever open, so the player's messages go to whichever screen that is.
let onScreen = null;
window.noodle.onLectureState((state) => onScreen?.state(state));
window.noodle.onLectureCard((card) => onScreen?.card(card));

const SIGN_IN = 'Sign in with your university account. Noodle remembers it.';
const ECHO = /(^|\.)echo360\.org\.uk$/;

// One lecture in Echo360's own player. The player is a view of its own above this page, so this page
// is the bar along the top, the space the player goes in, and what to say while there is nothing in it.
export function lectureView({ mod, id, go, back }) {
  const { noodle } = window;
  let lectures = [];
  let lecture = null;
  let open = false;
  let gone = false;

  const name = h('strong');
  const title = h('span', { class: 'soft lecture-bar-title' });
  const ask = iconButton('ask', 'Ask about this lecture', () => noodle.lectureCard({ open: !open }), { 'aria-expanded': 'false', disabled: true });
  const browser = iconButton('globe', 'Open in browser', () => window.open(lecture.url), { disabled: true });
  const previous = iconButton('left', 'Previous lecture', () => move(-1), { disabled: true });
  const next = iconButton('right', 'Next lecture', () => move(1), { disabled: true });

  const heading = h('h2');
  const reason = h('p', { class: 'soft' });
  const again = h('button', { type: 'button', class: 'btn', onclick: retry }, 'Try again');
  const outside = h('button', { type: 'button', class: 'btn plain', onclick: () => window.open(lecture.url) }, 'Open in browser');
  const buttons = h('div', { class: 'lecture-buttons' }, again, outside);
  const message = h('div', { class: 'lecture-message', role: 'status' }, heading, reason, buttons);
  const area = h('div', { class: 'lecture-area' }, message);
  const el = h('div', { class: 'lecture' },
    h('header', { class: 'topbar lecture-bar drag' }, iconButton('left', 'Back', back), h('div', { class: 'study-title' }, name, title),
      h('span', { class: 'fill' }), ask, browser, previous, next),
    area);

  function move(step) {
    const to = nextTo(lectures, id, step);
    if (to) go({ view: 'lecture', mod: mod.id, lecture: to.id }, { replace: true });
  }

  const say = (what, why = '', { retry: canRetry = true } = {}) => {
    heading.textContent = what;
    reason.textContent = why;
    reason.hidden = !why;
    again.hidden = !canRetry;
  };
  // A link inside Echo360 can lead to a lecture that isn't in the list.
  let other = false;
  const nameIt = () => { if (other) { name.textContent = 'Another lecture'; title.textContent = title.title = ''; return; } title.innerHTML = toInlineHtml(lecture.title); title.title = title.textContent; };

  function state({ status, host = '', lesson = null }) {
    if (!lecture) return;
    if (lesson && lesson !== lessonOf(lecture.url)) {
      const to = lectures.find((l) => lessonOf(l.url) === lesson);
      if (to) { go({ view: 'lecture', mod: mod.id, lecture: to.id }, { replace: true }); return; }
      other = true;
    }
    if (area.dataset.status !== status) area.dataset.status = status;
    ask.disabled = status !== 'ready';
    if (status === 'signin') title.textContent = title.title = SIGN_IN;
    else nameIt();
    buttons.hidden = status === 'loading';
    if (status === 'loading') say('Opening the lecture');
    if (status === 'offline') say('You’re offline', 'Lectures play from the internet. Check your connection.');
    if (status === 'failed') say('The lecture didn’t open', host && !ECHO.test(host) ? `It was sent to ${host}, which Noodle doesn’t open.` : 'Echo360 may be having trouble. Try again in a moment.');
  }

  function card({ open: now }) {
    open = now;
    ask.setAttribute('aria-expanded', String(open));
    ask.title = open ? 'Close the assistant' : 'Ask about this lecture';
    ask.setAttribute('aria-label', ask.title);
  }

  const bounds = () => { const { x, y, width, height } = area.getBoundingClientRect(); return { x, y, width, height }; };

  async function start() {
    state({ status: 'loading' });
    const about = { name: lectureName(lecture), module: `${mod.code} ${mod.name}`, title: lecture.title, topics: lecture.topics };
    const { ok, why } = await noodle.lectureOpen({ url: lecture.url, title: lecture.title, bounds: bounds(), about });
    if (ok || gone) return;
    state({ status: 'failed' });
    // Trying a bad link again would change nothing.
    if (why === 'address') say('The lecture didn’t open', 'Its link isn’t one Noodle can play.', { retry: false });
  }

  async function retry() {
    const { ok } = await noodle.lectureReload();
    if (!ok && !gone) start();
  }

  const watch = new ResizeObserver(() => { if (lecture) noodle.lectureBounds(bounds()); });

  loadLectures(mod).then((list) => {
    if (gone) return;
    lectures = list;
    lecture = list.find((l) => l.id === id);
    // Course files that have changed since the list was drawn.
    if (!lecture) { buttons.hidden = true; area.dataset.status = 'failed'; say('This lecture isn’t in your course files any more'); return; }
    name.textContent = lectureName(lecture);
    browser.disabled = false;
    previous.disabled = !nextTo(lectures, id, -1);
    next.disabled = !nextTo(lectures, id, 1);
    onScreen = { state, card };
    start();
    watch.observe(area);
  });

  return {
    el,
    destroy(next) {
      gone = true;
      onScreen = null;
      watch.disconnect();
      if (next?.view === 'settings') noodle.lectureHide(); else noodle.lectureClose();
    },
    commands: { next: () => move(1), previous: () => move(-1) },
  };
}
