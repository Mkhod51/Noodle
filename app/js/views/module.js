import { h, icon, iconButton } from '../dom.js';
import { mark, morph } from '../motion.js';
import { noodle, percentText } from '../noodle.js';
import { checksRow } from './checks.js';
import { progressPop } from './pop.js';
import { bar, tick, confidenceDots, pinButton, questionCount, reveal, skipButton } from '../widgets.js';
import { countdown, daysUntil, longDate } from '../dates.js';
import { pace } from '../suggest.js';
import { byWeek, loadLectures, shortDate } from '../lectures.js';
import { toInlineHtml } from '../markdown.js';
import { papersOf } from '../paper.js';
import { span } from '../exam.js';

// What has been read so far. Each module is read as the app starts, so its page is drawn whole the first time.
const known = new Map();
const readLectures = (mod) => loadLectures(mod).then((list) => { known.set(mod.id, list); return list; });
export const readAllLectures = (mods) => mods.forEach(readLectures);

// What state.folder holds while the lectures are showing. No folder of files is called this.
const LECTURES = ':lectures';

// One module: topics on the right, exam and files on the left.
export function moduleView({ mod, progress, pins, go, state, settings, from, setup, tutor, exams }) {
  const openTopic = state.topic ?? (progress.next(mod) || mod.subtopics[0])?.topic.id;
  const exam = progress.exam(mod);
  const q = progress.questions(mod);
  const c = progress.averageConfidence(mod);
  const start = progress.module(mod).percent;
  const strand = noodle({ key: mod.id, percent: start });
  const percent = percentText(strand.from, start, 'hero-percent');
  const heading = h('h1', {}, mod.name || mod.code);
  // Coming back from a subtopic, its name goes to its own row instead.
  if (from?.view !== 'study') mark(heading, 'title');
  mark(strand, 'noodle');
  mark(percent, 'percent');
  const ticked = h('span', { class: 'soft num' });
  const skipped = h('p', { class: 'soft side-skipped' });
  const skippedLine = reveal(progress.skippedIn(mod) > 0, skipped);
  const speed = h('span', { class: 'soft side-pace' });
  const drawSummary = () => {
    const p = progress.module(mod);
    const n = progress.skippedIn(mod);
    percent.set(p.percent);
    strand.set(p.percent);
    ticked.textContent = `${p.done} of ${p.total} subtopics`;
    if (n) skipped.textContent = `${n} skipped for now`;
    skippedLine.show(n > 0);
    speed.textContent = pace(p.total - p.done, daysUntil(exam.date)) || '';
  };
  drawSummary();

  const folderButtons = mod.files.map((folder) => h('button', {
    type: 'button', onclick: () => showFolder(state.folder === folder.name ? undefined : folder.name),
  }, h('span', {}, folder.name), h('span', { class: 'soft num' }, folder.files.length)));
  // Only there for a module with lectures.
  let lectures = known.get(mod.id) || [];
  const lectureCount = h('span', { class: 'soft num' }, lectures.length);
  const lectureButton = h('button', { type: 'button', onclick: () => showFolder(state.folder === LECTURES ? undefined : LECTURES) },
    h('span', {}, 'Lectures'), lectureCount);
  const lectureRow = reveal(lectures.length > 0, lectureButton);
  const checking = checksRow(setup, mod, { hasModel: tutor.hasModel, setsUp: true });
  const top = h('section', { class: 'mod-hero' },
    h('div', { class: 'mod-hero-text' }, h('span', { class: 'mod-code' }, mod.name ? mod.code : ''), heading),
    percent, strand,
    h('div', { class: 'mod-facts soft num' }, ticked, q.total > 0 && h('span', {}, questionCount(q)), c && h('span', {}, `Confidence ${c.average.toFixed(1)} of 4`)));
  const papers = papersOf(mod);
  const sat = exams.sitting()?.mod === mod.id ? exams.sitting() : null;
  const sit = papers.length > 0 && h('button', { type: 'button', class: 'side-sit', onclick: () => go({ view: 'exam', mod: mod.id }) },
    h('span', {}, sat ? `Carry on with ${sat.name}` : 'Sit a past paper'), h('span', { class: 'soft num' }, sat ? `${span(Math.max(0, Math.ceil(sat.minutes - sat.used / 60)))} left` : `${papers.length} to choose from`));
  const side = h('aside', { class: 'side' },
    skippedLine,
    h('button', { type: 'button', class: 'side-exam', title: 'Change the exam date', onclick: () => go({ view: 'settings', focus: mod.id }) },
      h('span', { class: 'soft' }, 'Exam'), h('strong', { class: 'num' }, countdown(exam.date)), h('span', { class: 'soft' }, longDate(exam.date)),
      exam.placeholder && h('span', { class: 'placeholder' }, 'Placeholder date'), speed),
    sit,
    h('nav', { class: 'side-files', 'aria-label': 'Files' }, lectureRow, folderButtons,
      h('button', { type: 'button', class: 'soft', onclick: () => go({ view: 'setup', mod: mod.id }) }, 'Add files or set up')), checking);

  // Topics and files take turns in the same place, so the rest of the page stays still.
  const topicList = topics();
  let main = topicList;
  const showFolder = (name) => {
    state.folder = name;
    const folder = mod.files.find((f) => f.name === name);
    const inLectures = name === LECTURES && lectures.length > 0;
    folderButtons.forEach((b, i) => { if (mod.files[i] === folder) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
    if (inLectures) lectureButton.setAttribute('aria-current', 'true'); else lectureButton.removeAttribute('aria-current');
    const now = inLectures ? lectureList() : folder ? files(folder) : topicList;
    main.replaceWith(now);
    main = now;
  };

  function lectureList() {
    const title = (l) => {
      const el = h('span', { class: 'lecture-title' });
      // Raw HTML in a title comes out as text.
      el.innerHTML = toInlineHtml(l.title);
      if (l.extra) el.append(h('span', { class: 'soft' }, ' (catch-up)'));
      return el;
    };
    return h('main', { class: 'mod-main' }, h('h2', { class: 'files-title' }, 'Lectures'),
      byWeek(lectures).map(({ week, lectures: list }) => h('section', { class: 'week' }, h('h3', { class: 'soft' }, `Week ${week}`),
        h('ul', { class: 'lectures' }, list.map((l) => h('li', {}, h('button', { type: 'button', onclick: () => go({ view: 'lecture', mod: mod.id, lecture: l.id }) },
          h('span', { class: 'soft num lecture-number' }, l.number), title(l), h('span', { class: 'soft num' }, shortDate(l.date)))))))));
  }

  function files(folder) {
    return h('main', { class: 'mod-main' }, h('h2', { class: 'files-title' }, folder.name),
      h('ul', { class: 'files' }, folder.files.map((f) => h('li', { class: 'file' }, h('button', {
        type: 'button', onclick: () => go({ view: 'study', mod: mod.id, file: f.file }),
      }, h('span', {}, f.name), icon('right', 14)), pinButton(pins, { mod, file: f.file })))));
  }

  function topics() {
    const study = new Map();
    const drawNext = () => { const next = progress.next(mod); for (const [sub, button] of study) button.classList.toggle('primary', sub === next); };
    let opened = null;

    const topicSection = (topic) => {
      const count = h('span', { class: 'soft num topic-count' });
      const done = bar(progress.topic(mod, topic).percent);
      const drawCount = () => {
        const p = progress.topic(mod, topic);
        const n = progress.skippedIn(mod, topic.subtopics);
        done.set(p.percent);
        count.textContent = [n && `${n} skipped`, p.total && `${p.done}/${p.total}`].filter(Boolean).join(', ');
      };
      const row = (sub) => {
        const q = progress.questions(mod, [sub]);
        const changed = () => {
          el.dataset.done = String(progress.isDone(mod, sub));
          el.dataset.skipped = String(progress.isSkipped(mod, sub));
          skip.show();
          drawCount();
          drawSummary();
          drawNext();
        };
        const skip = skipButton(progress, mod, sub, () => changed());
        const button = h('button', { type: 'button', class: 'btn', 'aria-label': `Study ${sub.name}`, onclick: () => { morph({ title: name }); go({ view: 'study', mod: mod.id, sub: sub.id }); } }, 'Study');
        const name = h('span', { class: 'sub-name' }, h('span', {}, sub.name), sub.optional && h('span', { class: 'soft' }, ' (optional)'));
        if (from?.view === 'study' && from.sub === sub.id && topic.id === openTopic) mark(name, 'title');
        study.set(sub, button);
        const el = h('div', { class: 'sub', 'data-done': String(progress.isDone(mod, sub)), 'data-skipped': String(progress.isSkipped(mod, sub)) },
          tick(`Done: ${sub.name}`, progress.isDone(mod, sub), () => { const now = progress.toggleDone(mod, sub); changed(); if (now && progress.module(mod).percent === 100) progressPop({ mod, progress, go }); return now; }),
          name,
          skip,
          confidenceDots(progress.confidence(mod, sub)),
          h('span', { class: `sub-count num ${q.total && q.done === q.total ? 'all' : 'soft'}` }, questionCount(q)),
          button);
        return el;
      };
      drawCount();
      const list = reveal(topic.id === openTopic, h('div', { class: 'subs' }, topic.note && h('p', { class: 'soft topic-note' }, topic.note), topic.subtopics.map(row)));
      const head = h('button', { type: 'button', class: 'topic-head' }, icon('right', 14), h('span', { class: 'topic-name' }, topic.name), done, count);
      const section = { show(on) { head.setAttribute('aria-expanded', String(on)); list.show(on); } };
      section.show(topic.id === openTopic);
      if (topic.id === openTopic) opened = section;
      // One topic is open at a time. The heading you clicked stays put while the one above it closes.
      head.addEventListener('click', () => {
        const on = opened !== section;
        holdStill(head);
        opened?.show(false);
        section.show(on);
        opened = on ? section : null;
        state.topic = on ? topic.id : '';
      });
      return h('section', { class: 'topic' }, head, list);
    };

    const el = h('main', { class: 'mod-main' }, mod.topics.map(topicSection), !mod.topics.length && h('div', { class: 'welcome' }, h('h2', {}, 'No topics yet'), h('p', { class: 'soft' }, 'Topics come from your lecture notes. Add them, and Noodle makes a topic of each.'),
      h('button', { type: 'button', class: 'btn primary', onclick: () => go({ view: 'setup', mod: mod.id }) }, 'Add files')));
    drawNext();
    return el;
  }

  const el = h('div', { class: 'screen module' },
    h('header', { class: 'topbar drag' }, iconButton('left', 'Main menu', () => { morph({ title: heading, noodle: strand, percent }); go({ view: 'menu' }); }), h('span', { class: 'fill' }), iconButton('settings', 'Settings', () => go({ view: 'settings' }))),
    top, h('div', { class: 'mod-cols' }, main, side));
  if (state.folder) showFolder(state.folder);
  // Usually nothing is new. Course files that have only just arrived open the row smoothly.
  readLectures(mod).then((list) => {
    if (list === lectures || (!list.length && !lectures.length)) return;
    lectures = list;
    lectureCount.textContent = list.length;
    lectureRow.show(list.length > 0);
    if (state.folder === LECTURES) showFolder(LECTURES);
  });

  // Scrolls along with whatever is opening and closing above `target`, until you scroll yourself.
  let holding = 0;
  el.addEventListener('wheel', () => { holding = 0; }, { passive: true });
  function holdStill(target) {
    const { top } = target.getBoundingClientRect();
    const until = performance.now() + 300;
    const mine = holding = until;
    const step = () => {
      if (holding !== mine || !el.isConnected) return;
      el.scrollTop += target.getBoundingClientRect().top - top;
      if (performance.now() < until) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  return el;
}
