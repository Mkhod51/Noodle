import { h, icon } from '../dom.js';
import { toHtml } from '../markdown.js';
import { aboutQuestion } from '../tutor.js';
import { reveal } from '../widgets.js';
import { askFold } from './ask.js';

// "More like this" under a question: a fresh question like it, shown once its answer has been checked. Only when asked.
// Gives { button, body, destroy }. What was made stays until Noodle closes, and carries on being made if you go elsewhere.
export function anotherFold({ tutor, mod, sub, q }) {
  const key = `${mod.id}/${q.id}`;
  const makers = tutor.another;
  const one = makers.of(key);
  const start = () => { tutor.wake(); makers.start(key, mod, sub, q); };
  const list = h('div', { class: 'another-list' });
  const said = h('p', { class: 'soft', role: 'status' });
  const dots = h('span', { class: 'ask-wait', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'));
  const stop = h('button', { type: 'button', class: 'btn', onclick: () => makers.stop(key) }, 'Stop');
  const again = h('button', { type: 'button', class: 'btn', onclick: start });
  const settings = h('button', { type: 'button', class: 'btn', onclick: tutor.openSettings }, 'Settings');
  const row = h('div', { class: 'another-row' }, dots, said, stop, settings, again);
  const body = reveal(false, h('div', { class: 'another' }, list, row));
  const button = h('button', { type: 'button', class: 'btn ask-open', title: 'Practise a fresh question like this one' }, icon('plus', 14), 'More like this');
  const asks = [];

  const card = ({ question, answer }, n) => {
    const text = h('div', { class: 'written' });
    text.innerHTML = toHtml(question);
    const worked = h('div', { class: 'written' });
    worked.innerHTML = toHtml(answer);
    const inner = reveal(false, h('div', { class: 'answer' }, worked));
    const fold = h('button', { type: 'button', class: 'fold', 'aria-expanded': 'false', onclick: () => {
      const open = fold.getAttribute('aria-expanded') !== 'true';
      fold.setAttribute('aria-expanded', String(open));
      inner.show(open);
    } }, icon('right', 14), 'Answer');
    const ask = askFold({
      tutor, key: `${key}/like-${n}`, prompt: 'question',
      hints: () => [mod.name, sub.topic?.name, sub.name],
      about: async () => aboutQuestion(mod, sub, { id: `${q.id}-like-${n}`, source: 'extra practice' }, { question, answer }),
    });
    asks.push(ask);
    return h('section', { class: 'another-card' }, text, h('div', { class: 'fold-row' }, fold, ask.button), ask.body, inner);
  };

  const draw = () => {
    while (list.children.length < one.made.length) list.append(card(one.made[list.children.length], list.children.length + 1));
    const ready = tutor.ready();
    dots.hidden = stop.hidden = !one.busy;
    settings.hidden = ready || one.busy;
    again.hidden = one.busy || !ready || one.problem === 'words';
    again.textContent = one.failed || one.problem ? 'Try again' : one.made.length ? 'Another one' : 'Write one';
    const text = one.busy ? `${one.step}…`
      : !ready ? 'The study assistant isn’t set up, and it writes these.'
        : one.problem === 'words' ? 'This question isn’t written out as text yet, so there’s nothing to go by.'
          : one.problem ? tutor.problem(one.problem)
            : one.failed ? 'None of the questions it wrote had an answer that checked out, so there’s nothing to show.'
              : one.made.length ? 'Its answer was worked out twice and came out the same. It can still be wrong.' : 'A new question of the same kind, with its answer checked first. It can take a few minutes.';
    if (said.textContent !== text) said.textContent = text;
  };
  const show = (open) => { one.open = open; button.setAttribute('aria-expanded', String(open)); body.show(open); };
  button.addEventListener('click', () => {
    show(!one.open);
    if (one.open && !one.busy && !one.made.length && !one.failed && !one.problem && tutor.ready()) start();
  });
  const offs = [makers.watch(key, draw), tutor.watch(draw)];
  draw();
  show(!!one.open);
  return { button, body, destroy() { offs.forEach((off) => off()); asks.forEach((ask) => ask.destroy()); } };
}
