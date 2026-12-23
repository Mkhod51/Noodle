import { h, icon, iconButton } from '../dom.js';
import { bar, tick, confidenceDots, pinButton, questionCount } from '../widgets.js';
import { countdown, daysUntil, longDate } from '../dates.js';
import { pace } from '../suggest.js';

// One module: topics on the right, exam and files on the left.
export function moduleView({ mod, progress, pins, go, assets, state }) {
  const next = progress.next(mod);
  const openTopic = state.topic ?? (next || mod.subtopics[0]).topic.id;
  const summary = h('div', {});
  const exam = progress.exam(mod);
  const speed = h('span', { class: 'soft side-pace' });
  const drawSummary = () => {
    const p = progress.module(mod);
    const c = progress.averageConfidence(mod);
    const q = progress.questions(mod);
    speed.textContent = pace(p.total - p.done, daysUntil(exam.date)) || '';
    summary.replaceChildren(...[
      h('div', { class: 'side-progress' }, h('strong', { class: 'num' }, `${p.percent}%`), h('span', { class: 'soft num' }, `${p.done} of ${p.total} subtopics`)),
      bar(p.percent),
      q.total > 0 && h('div', { class: 'side-questions' }, h('span', { class: 'soft num' }, questionCount(q)), bar(q.percent, true)),
      h('p', { class: 'soft side-conf' }, c ? `Average confidence ${c.average.toFixed(1)} of 4` : 'No confidence ratings yet')].filter(Boolean));
  };
  drawSummary();

  const side = h('aside', { class: 'side' }, summary,
    h('button', { type: 'button', class: 'side-exam', title: 'Change the exam date', onclick: () => go({ view: 'settings', focus: mod.id }) },
      h('span', { class: 'soft' }, 'Exam'), h('strong', { class: 'num' }, countdown(exam.date)), h('span', { class: 'soft' }, longDate(exam.date)),
      exam.placeholder && h('span', { class: 'placeholder' }, 'Placeholder date'), speed),
    h('nav', { class: 'side-files', 'aria-label': 'Files' }, mod.files.map((folder) => h('button', {
      type: 'button', 'aria-current': state.folder === folder.name ? 'true' : null,
      onclick: () => go({ view: 'module', mod: mod.id, folder: state.folder === folder.name ? undefined : folder.name }, { replace: true }),
    }, h('span', {}, folder.name), h('span', { class: 'soft num' }, folder.files.length)))));

  const folder = mod.files.find((f) => f.name === state.folder);
  const main = folder ? files() : topics();

  function files() {
    return h('main', { class: 'mod-main' }, h('h2', { class: 'files-title' }, folder.name),
      h('ul', { class: 'files' }, folder.files.map((f) => h('li', { class: 'file' }, h('button', {
        type: 'button', disabled: !assets.ready, onclick: () => go({ view: 'study', mod: mod.id, file: f.file }),
      }, h('span', {}, f.name), icon('right', 14)), pinButton(pins, { mod, file: f.file })))));
  }

  function topics() {
    return h('main', { class: 'mod-main' }, mod.topics.map((topic) => {
      const count = h('span', { class: 'soft num' });
      const drawCount = () => { const p = progress.topic(mod, topic); count.textContent = p.total ? `${p.done}/${p.total}` : ''; };
      drawCount();
      const list = h('div', { class: 'subs' }, topic.note && h('p', { class: 'soft topic-note' }, topic.note), topic.subtopics.map((sub) => {
        const q = progress.questions(mod, [sub]);
        const row = h('div', { class: 'sub', 'data-done': String(progress.isDone(mod, sub)) },
          tick(`Done: ${sub.name}`, progress.isDone(mod, sub), () => {
            const now = progress.toggleDone(mod, sub);
            row.dataset.done = String(now);
            drawCount();
            drawSummary();
            return now;
          }),
          h('span', { class: 'sub-name' }, sub.name, sub.optional && h('span', { class: 'soft' }, ' (optional)')),
          confidenceDots(progress.confidence(mod, sub)),
          h('span', { class: `sub-count num ${q.total && q.done === q.total ? 'all' : 'soft'}` }, questionCount(q)),
          h('button', { type: 'button', class: sub === next ? 'btn primary' : 'btn', 'aria-label': `Study ${sub.name}`, onclick: () => go({ view: 'study', mod: mod.id, sub: sub.id }) }, 'Study'));
        return row;
      }));
      const head = h('button', { type: 'button', class: 'topic-head', 'aria-expanded': String(topic.id === openTopic) }, icon('right', 14), h('span', { class: 'topic-name' }, topic.name), count);
      const section = h('section', { class: 'topic' }, head, list);
      const show = (on) => { head.setAttribute('aria-expanded', String(on)); list.hidden = !on; };
      show(topic.id === openTopic);
      head.addEventListener('click', () => {
        const on = head.getAttribute('aria-expanded') !== 'true';
        for (const other of section.parentElement.querySelectorAll('.topic-head[aria-expanded="true"]')) {
          other.setAttribute('aria-expanded', 'false');
          other.nextElementSibling.hidden = true;
        }
        show(on);
        state.topic = on ? topic.id : '';
      });
      return section;
    }));
  }

  return h('div', { class: 'screen module' },
    h('header', { class: 'topbar drag' }, iconButton('left', 'Main menu', () => go({ view: 'menu' })),
      h('strong', {}, mod.code), h('span', { class: 'soft' }, mod.name), h('span', { class: 'fill' }), iconButton('settings', 'Settings', () => go({ view: 'settings' }))),
    h('div', { class: 'mod-cols' }, side, main));
}
