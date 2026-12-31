import { h, icon } from '../dom.js';
import { play } from '../sound.js';
import { reveal } from '../widgets.js';
import { toHtml, toInlineHtml } from '../markdown.js';
import { quizText } from '../quiz.js';
import { aboutQuiz } from '../tutor.js';
import { askFold } from './ask.js';

// What you chose, until you quit or start again, so changing tabs doesn't lose it.
const chosen = new Map();

const html = (tag, className, text, make = toHtml) => {
  const el = h(tag, { class: className });
  el.innerHTML = make(text);
  return el;
};

// A few multiple choice questions on one subtopic. Choosing shows the right one and why. Each has the assistant under it,
// which gives hints until something is chosen and explains after that.
export async function quizDoc(mod, sub, { onAnswered, tutor }) {
  const quiz = await quizText(mod, sub);
  if (!quiz.length) {
    return h('div', { class: 'doc empty' }, h('h2', {}, 'No quiz yet'), h('p', { class: 'soft' }, 'Setting up the module with AI writes one for each subtopic.'));
  }
  const id = `${mod.id}/${sub.id}`;
  if (!chosen.has(id)) chosen.set(id, new Map());
  const mine = chosen.get(id);

  const cards = quiz.map((q, n) => {
    const right = q.choices.findIndex((c) => c.right);
    const verdict = h('strong', {});
    const why = reveal(false, h('div', { class: 'quiz-why' }, verdict, html('div', 'written', q.why)));
    const buttons = q.choices.map((c, i) => h('button', { type: 'button', class: 'choice', onclick: () => {
      if (mine.has(n)) return;
      mine.set(n, i);
      buttons[i].classList.add('picked');
      play(i === right ? 'right' : 'wrong');
      onAnswered();
    } }, h('span', { class: 'choice-mark' }), html('span', 'choice-text', c.text, toInlineHtml)));
    const ask = askFold({
      tutor,
      key: `${id}/quiz/${n}`,
      prompt: 'quiz',
      hints: () => [mod.name, sub?.topic?.name, sub?.name, q.ask, ...q.choices.map((c) => c.text)],
      about: () => aboutQuiz(mod, sub, q, n, mine.get(n)),
      offers: (kind) => kind === (mine.has(n) ? 'why' : 'hint'),
    });
    const draw = () => {
      const pick = mine.get(n);
      const done = pick !== undefined;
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
    const el = h('section', { class: 'quiz-question' }, html('div', 'written quiz-ask', q.ask), h('div', { class: 'choices' }, buttons), why, h('div', { class: 'quiz-more' }, ask.button), ask.body);
    return { el, draw, ask, won: () => mine.get(n) === right };
  });

  const score = h('strong', {});
  const pips = quiz.map(() => h('i'));
  const end = reveal(false, h('div', { class: 'quiz-end' }, score, h('button', { type: 'button', class: 'btn', onclick: () => { mine.clear(); cards.forEach((c) => c.ask.reset()); onAnswered(); doc.parentElement?.scrollTo({ top: 0, behavior: 'smooth' }); } }, 'Start again')));
  const doc = h('div', { class: 'doc quiz' }, h('p', { class: 'soft left quiz-top' }, `${quiz.length} quick questions`, h('span', { class: 'quiz-pips', 'aria-hidden': 'true' }, pips)), cards.map((c) => c.el), end);
  doc.sync = () => {
    cards.forEach((c) => c.draw());
    pips.forEach((p, i) => { p.dataset.state = !mine.has(i) ? 'open' : cards[i].won() ? 'right' : 'wrong'; });
    score.textContent = `${cards.filter((c) => c.won()).length} of ${quiz.length} right`;
    end.show(mine.size === quiz.length);
  };
  doc.destroy = () => cards.forEach((c) => c.ask.destroy());
  doc.sync();
  return doc;
}
