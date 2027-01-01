import { h, icon } from '../dom.js';
import { play } from '../sound.js';
import { reveal } from '../widgets.js';
import { toHtml, toInlineHtml } from '../markdown.js';
import { quizKey } from '../checked.js';
import { quizText } from '../quiz.js';
import { aboutQuiz } from '../tutor.js';
import { askFold } from './ask.js';

// What you chose, by question, until you quit or start again, so changing tabs doesn't lose it.
const chosen = new Map();

const html = (tag, className, text, make = toHtml) => {
  const el = h(tag, { class: className });
  el.innerHTML = make(text);
  return el;
};

// A few multiple choice questions on one subtopic. Choosing shows the right one and why. Each has the assistant under it,
// which gives hints until something is chosen and explains after that.
// A quiz that hasn't been checked yet says so. If a check finds a question is wrong while it is on screen, the question stays
// where it is, says so, and doesn't count.
export async function quizDoc(mod, sub, { onAnswered, tutor, checked }) {
  const quiz = await quizText(mod, sub);
  if (!quiz.length) {
    // Written, but every question failed its check.
    if (quiz.emptied) return h('div', { class: 'doc empty' }, h('h2', {}, 'No quiz here'), h('p', { class: 'soft' }, 'None of the questions written for this one passed their check, so they were taken out.'));
    return h('div', { class: 'doc empty' }, h('h2', {}, 'No quiz yet'), h('p', { class: 'soft' }, 'Setting up the module with AI writes one for each subtopic.'));
  }
  const id = `${mod.id}/${sub.id}`;
  if (!chosen.has(id)) chosen.set(id, new Map());
  const mine = chosen.get(id);
  const key = quizKey(mod, sub);
  let waiting = !!sub.unchecked;
  const gone = new Set();

  const cards = quiz.map((q, n) => {
    const right = q.choices.findIndex((c) => c.right);
    const verdict = h('strong', {});
    const why = reveal(false, h('div', { class: 'quiz-why' }, verdict, html('div', 'written', q.why)));
    const buttons = q.choices.map((c, i) => h('button', { type: 'button', class: 'choice', onclick: () => {
      if (mine.has(q.ask)) return;
      mine.set(q.ask, i);
      if (waiting) checked?.saw(key, q.ask);
      buttons[i].classList.add('picked');
      play(i === right ? 'right' : 'wrong');
      onAnswered();
    } }, h('span', { class: 'choice-mark' }), html('span', 'choice-text', c.text, toInlineHtml)));
    const ask = askFold({
      tutor,
      key: `${id}/quiz/${q.ask}`,
      prompt: 'quiz',
      hints: () => [mod.name, sub?.topic?.name, sub?.name, q.ask, ...q.choices.map((c) => c.text)],
      about: () => aboutQuiz(mod, sub, q, n, mine.get(q.ask)),
      offers: (kind) => kind === (mine.has(q.ask) ? 'why' : 'hint'),
    });
    const wrong = reveal(false, h('p', { class: 'warn quiz-wrong', role: 'status' }, 'This question has a mistake in it, so it doesn’t count. It’s gone from the quiz next time you open it.'));
    const draw = () => {
      const pick = mine.get(q.ask);
      const done = pick !== undefined;
      wrong.show(gone.has(q.ask));
      buttons.forEach((b, i) => {
        const state = !done ? 'open' : i === right ? 'right' : i === pick ? 'wrong' : 'other';
        if (b.dataset.state === state) return;
        b.dataset.state = state;
        b.setAttribute('aria-disabled', String(done));
        b.firstChild.replaceChildren(state === 'right' ? icon('check', 14) : state === 'wrong' ? icon('close', 14) : 'ABCDEF'[i]);
      });
      if (!done) buttons.forEach((b) => b.classList.remove('picked'));
      if (done) verdict.textContent = pick === right ? 'Right' : `Not quite, it's ${'ABCDEF'[right]}`;
      why.show(done);
      ask.sync();
    };
    const el = h('section', { class: 'quiz-question' }, wrong, html('div', 'written quiz-ask', q.ask), h('div', { class: 'choices' }, buttons), why, h('div', { class: 'quiz-more' }, ask.button), ask.body);
    return { el, draw, ask, counts: () => !gone.has(q.ask), done: () => mine.has(q.ask), won: () => mine.get(q.ask) === right };
  });

  const score = h('strong', {});
  const pips = quiz.map(() => h('i'));
  const end = reveal(false, h('div', { class: 'quiz-end' }, score, h('button', { type: 'button', class: 'btn', onclick: () => { mine.clear(); cards.forEach((c) => c.ask.reset()); onAnswered(); doc.parentElement?.scrollTo({ top: 0, behavior: 'smooth' }); } }, 'Start again')));
  const note = h('span', { class: 'unchecked' }, 'Not checked yet');
  // Something they answered last time was wrong.
  const sorry = checked?.wrong(key).filter((ask) => !quiz.some((q) => q.ask === ask)).length || 0;
  const told = reveal(sorry > 0, h('p', { class: 'warn quiz-wrong' }, `${sorry === 1 ? 'A question you answered here had a mistake in it. It’s been taken out, and' : `${sorry} questions you answered here had mistakes in them. They’ve been taken out, and`} your answer doesn’t count.`));
  checked?.told(key);
  const doc = h('div', { class: 'doc quiz' }, told, h('p', { class: 'soft left quiz-top' }, h('span', {}, quiz.length === 1 ? 'One quick question' : `${quiz.length} quick questions`, note), h('span', { class: 'quiz-pips', 'aria-hidden': 'true' }, pips)), cards.map((c) => c.el), end);
  doc.sync = () => {
    cards.forEach((c) => c.draw());
    pips.forEach((p, i) => { p.dataset.state = !cards[i].done() || !cards[i].counts() ? 'open' : cards[i].won() ? 'right' : 'wrong'; });
    note.hidden = !waiting;
    const counted = cards.filter((c) => c.counts());
    score.textContent = `${counted.filter((c) => c.won()).length} of ${counted.length} right`;
    end.show(counted.length > 0 && counted.every((c) => c.done()));
  };
  const stop = checked?.watch((e) => {
    if (e.key !== key) return;
    waiting = false;
    e.gone.forEach((ask) => gone.add(ask));
    // They can see it now, so they needn't be told again.
    checked.told(key);
    doc.sync();
  });
  doc.destroy = () => { stop?.(); cards.forEach((c) => c.ask.destroy()); };
  doc.sync();
  return doc;
}
