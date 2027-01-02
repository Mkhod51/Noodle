import { h, icon } from '../dom.js';
import { labelPicker, reveal, tick } from '../widgets.js';
import { bookOf, linksFor } from '../book.js';
import { copyText, questionText } from '../questions.js';
import { toHtml } from '../markdown.js';
import { hasQuiz } from '../quiz.js';
import { aboutQuestion } from '../tutor.js';
import { answerKey } from '../checked.js';
import { anotherFold } from './another.js';
import { askFold } from './ask.js';

const block = (children) => h('div', { class: 'doc' }, children);

// The pages of a subtopic, with a way into the full file at that point.
export function pagesDoc(viewer, mod, ranges, openFile) {
  const book = bookOf(mod, ranges[0].file);
  const jump = (name, range) => range && h('button', { type: 'button', class: 'btn', onclick: () => openFile(book.file, range[0]) }, name);
  return block([book && h('p', { class: 'book-jump' }, jump('Contents', book.contents), jump('Index', book.index)), ranges.map((r) => [
    viewer.pages(r.file, r.pages[0], r.pages[1], r.box),
    h('p', { class: 'doc-more' }, h('button', { type: 'button', class: 'btn', onclick: () => openFile(r.file, r.pages[0]) }, 'Open the whole file here')),
  ])]);
}

export async function questionsDoc(viewer, mod, sub, progress, { onAnswered, openAnswers, onChange, tutor, checked }) {
  if (!sub.questions.length) {
    return h('div', { class: 'doc empty' }, h('h2', {}, 'No questions for this one'),
      h('p', {}, `Nothing in your files covers ${sub.name}.`),
      hasQuiz(sub) && h('p', { class: 'soft' }, 'The Quiz tab has a few to check you understood it.'));
  }
  const left = h('p', { class: 'soft left' });
  const drawLeft = () => {
    const n = sub.questions.filter((q) => !progress.isAnswered(mod, q)).length;
    left.textContent = n ? `${n} of ${sub.questions.length} left to do` : `All ${sub.questions.length} done`;
  };
  const cards = sub.questions.map((q) => questionCard(viewer, mod, q, progress, {
    onAnswered,
    tutor,
    checked,
    open: openAnswers.has(q.id),
    onToggle(open) { if (open) openAnswers.add(q.id); else openAnswers.delete(q.id); onChange(); },
  }));
  const doc = block([left, cards.map((c) => c.el)]);
  doc.sync = () => { drawLeft(); cards.forEach((c) => c.sync()); };
  doc.destroy = () => cards.forEach((c) => c.destroy());
  doc.sync();
  await Promise.all(cards.map((c) => c.ready));
  return doc;
}

// One question: its tick, labels, Copy buttons, picture and answer. `ready` waits for an answer that starts open.
export function questionCard(viewer, mod, q, progress, { onAnswered, onToggle = () => {}, open = false, tutor = null, checked = null }) {
  const box = tick(`Done: ${q.source}`, progress.isAnswered(mod, q), () => {
    const now = progress.toggleAnswered(mod, q);
    onAnswered();
    return now;
  });
  const labels = labelPicker(q.source, progress.label(mod, q), (label) => {
    const now = progress.setLabel(mod, q, label);
    onAnswered();
    return now;
  });
  const sub = mod.subtopics.find((s) => s.questions.includes(q));
  const ask = tutor && askFold({
    tutor,
    key: `${mod.id}/${q.id}`,
    prompt: 'question',
    hints: () => [mod.name, sub?.topic?.name, sub?.name, q.hint],
    about: async () => aboutQuestion(mod, sub, q, await questionText(mod, q)),
  });
  const another = tutor?.another && sub && anotherFold({ tutor, mod, sub, q });
  const fold = answerFold(viewer, mod, q, onToggle, ask, checked, another);
  const el = h('section', { class: 'question' },
    h('header', {}, box, h('strong', {}, q.source), labels, copyButton(mod, q, 'question', 'Copy'), copyButton(mod, q, 'both', 'Copy both')),
    viewer.crops(q.question), q.hint && h('p', { class: 'hint' }, q.hint), fold.parts);
  const sync = () => { const now = progress.isAnswered(mod, q); box.show(now); labels.show(progress.label(mod, q)); el.dataset.done = String(now); };
  sync();
  return { el, sync, ready: open ? fold.open() : null, destroy: () => { fold.stop(); ask?.destroy(); another?.destroy(); } };
}

// Copies the question, the answer or both as text, with maths as LaTeX, ready to paste into a chat.
function copyButton(mod, q, what, name) {
  const label = h('span', {}, name);
  const title = { question: 'Copy the question', answer: 'Copy the answer', both: 'Copy the question and its answer' }[what];
  const button = h('button', { type: 'button', class: `btn copy copy-${what}`, title, 'aria-label': `${title}: ${q.source}` }, icon('copy', 14), label);
  let timer = null;
  button.addEventListener('click', async () => {
    const text = copyText(mod, q, await questionText(mod, q), what);
    const ok = text && await navigator.clipboard.writeText(text).then(() => true, () => false);
    button.dataset.state = ok ? 'copied' : 'failed';
    button.firstChild.replaceWith(icon(ok ? 'check' : 'close', 14));
    label.textContent = ok ? 'Copied' : 'No text yet';
    clearTimeout(timer);
    timer = setTimeout(() => { delete button.dataset.state; button.firstChild.replaceWith(icon('copy', 14)); label.textContent = name; }, 1600);
  });
  return button;
}

// The answer drops down under its question. Official answers come first, and are the only ones labelled, apart from those
// that haven't been checked yet. One that a check puts right changes where it is, and says so to someone who had read it.
function answerFold(viewer, mod, q, onToggle, ask, checked, another) {
  const key = answerKey(mod, q);
  let waiting = !!q.unchecked;
  const note = h('span', { class: 'unchecked', hidden: !waiting }, 'Not checked yet');
  const inner = h('div', { class: 'answer' });
  const body = reveal(false, inner);
  const button = h('button', { type: 'button', class: 'fold', 'aria-expanded': 'false' }, icon('right', 14), 'Answer', q.answer && h('span', { class: 'soft' }, 'Official'), note);
  let filled = false;
  const show = async (open) => {
    if (open && waiting) checked?.saw(key);
    if (open && !filled) {
      filled = true;
      inner.replaceChildren();
      if (checked?.wrong(key).length) { inner.append(h('p', { class: 'warn', role: 'status' }, 'This answer had a mistake when you last read it. It’s been put right.')); checked.told(key); }
      if (q.answer) inner.append(...viewer.crops(q.answer));
      const { answer } = await questionText(mod, q);
      if (answer) {
        const text = h('div', { class: 'written' });
        text.innerHTML = toHtml(answer);
        inner.append(...(q.answer ? [h('p', { class: 'soft from' }, 'Extra explanation')] : []), text);
      } else if (!q.answer) {
        filled = false;
        inner.replaceChildren(h('p', { class: 'soft' }, 'No answer yet. Setting up the module with AI adds one, once the work no longer counts.'));
      }
    }
    button.setAttribute('aria-expanded', String(open));
    body.show(open);
  };
  button.addEventListener('click', async () => {
    const open = button.getAttribute('aria-expanded') !== 'true';
    await show(open);
    onToggle(open);
  });
  const stop = checked?.watch((e) => {
    if (e.key !== key) return;
    waiting = false;
    note.hidden = true;
    if (!e.changed) return;
    filled = false;
    if (button.getAttribute('aria-expanded') === 'true') show(true);
  }) || (() => {});
  return { stop, parts: [h('div', { class: 'fold-row' }, button, copyButton(mod, q, 'answer', 'Copy answer'), ask?.button, another?.button), ask?.body, body, another?.body], open: () => show(true) };
}

// A whole file. Books also get a bar for jumping around, and links on their contents and index pages.
export async function fileDoc(viewer, mod, file, scroller) {
  const book = bookOf(mod, file);
  try {
    if (!book) return block(await viewer.whole(file));
    let sheets = [];
    const been = [];
    const back = h('button', { type: 'button', class: 'btn', hidden: true, onclick: () => { scroller.scrollTop = been.pop() * scroller.scrollHeight; back.hidden = !been.length; } }, icon('left', 14), 'Back');
    const go = (page) => {
      const sheet = sheets[page - 1];
      if (!sheet) return;
      been.push(scroller.scrollTop / scroller.scrollHeight);
      back.hidden = false;
      sheet.scrollIntoView();
    };
    const box = h('input', { type: 'text', inputmode: 'numeric', size: '4', 'aria-label': 'Go to page', placeholder: 'Page' });
    const form = h('form', { onsubmit: (e) => {
      e.preventDefault();
      const page = Number.parseInt(box.value, 10);
      if (page > 0) go(page + book.offset);
      box.value = '';
      box.blur();
    } }, box);
    const jump = (name, range) => range && h('button', { type: 'button', class: 'btn', onclick: () => go(range[0]) }, name);
    sheets = await viewer.whole(file, linksFor(book, go));
    return h('div', { class: 'doc book' }, h('div', { class: 'book-bar' }, jump('Contents', book.contents), jump('Index', book.index), form, back), sheets);
  } catch {
    return h('div', { class: 'doc empty' }, h('h2', {}, 'This file could not be opened'), h('p', { class: 'soft' }, 'It may be missing from the module’s folder.'));
  }
}
