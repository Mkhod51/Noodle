import { h } from '../dom.js';
import { tick } from '../widgets.js';

const block = (children) => h('div', { class: 'doc' }, children);

// The pages of a subtopic, with a way into the full file at that point.
export function pagesDoc(viewer, ranges, openFile) {
  return block(ranges.map((r) => [
    viewer.pages(r.file, r.pages[0], r.pages[1], r.box),
    h('p', { class: 'doc-more' }, h('button', { type: 'button', class: 'btn', onclick: () => openFile(r.file, r.pages[0]) }, 'Open the whole file here')),
  ]));
}

export function questionsDoc(viewer, mod, sub, progress) {
  if (!sub.questions.length) {
    return h('div', { class: 'doc empty' }, h('h2', {}, 'No questions for this one'),
      h('p', {}, `Nothing in your files covers ${sub.name}.`),
      h('p', { class: 'soft' }, 'Ask Claude to write some if you want practice.'));
  }
  const left = h('p', { class: 'soft left' });
  const drawLeft = () => {
    const n = sub.questions.filter((q) => !progress.isAnswered(mod, q)).length;
    left.textContent = n ? `${n} of ${sub.questions.length} left to do` : `All ${sub.questions.length} done`;
  };
  drawLeft();
  return block([left, sub.questions.map((q) => {
    const answer = h('div', { class: 'answer', hidden: true });
    const show = q.answer && h('button', { type: 'button', class: 'btn', 'aria-expanded': 'false' }, 'Show answer');
    show?.addEventListener('click', () => {
      const open = answer.hidden;
      if (open && !answer.childElementCount) answer.append(h('p', { class: 'soft' }, 'Official answer'), ...viewer.crops(q.answer));
      answer.hidden = !open;
      show.textContent = open ? 'Hide answer' : 'Show answer';
      show.setAttribute('aria-expanded', String(open));
    });
    const card = h('section', { class: 'question', 'data-done': String(progress.isAnswered(mod, q)) },
      h('header', {}, tick(`Done: ${q.source}`, progress.isAnswered(mod, q), () => {
        const now = progress.toggleAnswered(mod, q);
        card.dataset.done = String(now);
        drawLeft();
        return now;
      }), h('strong', {}, q.source), show),
      viewer.crops(q.question), q.hint && h('p', { class: 'hint' }, q.hint), answer);
    return card;
  })]);
}

export async function fileDoc(viewer, file) {
  try {
    return block(await viewer.whole(file));
  } catch {
    return h('div', { class: 'doc empty' }, h('h2', {}, 'This file could not be opened'), h('p', { class: 'soft' }, 'It may be missing from your course files. Settings has a button that checks for new files.'));
  }
}
