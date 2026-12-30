// What shows when a subtopic is done: how much further along the module is, and where to go next.
import { h, icon, iconButton, leave } from '../dom.js';
import { noodle, percentText } from '../noodle.js';
import { play } from '../sound.js';

let timer = null;

export function closePop() {
  clearTimeout(timer);
  document.querySelectorAll('.pop-done:not(.leaving)').forEach(leave);
}

// `next` is the subtopic to offer, and `open` goes to it.
export function progressPop({ mod, progress, next, open }) {
  closePop();
  play('done');
  const { percent, done, total } = progress.module(mod);
  const strand = noodle({ key: mod.id, percent, width: 300, height: 46, strand: 3.4, gap: 1.6, turn: 12 });
  const count = percentText(strand.from, percent, '');
  const el = h('div', { class: 'pop-done', role: 'status' },
    h('div', { class: 'pop-line' }, h('strong', {}, percent === 100 ? `${mod.code} is finished` : `${mod.code}, ${done} of ${total} done`), count), strand,
    next && h('button', { type: 'button', class: 'btn pop-next', onclick: () => { closePop(); open(); } }, h('span', {}, h('span', { class: 'soft' }, 'Next'), ` ${next.name}`), icon('right', 14)));
  const close = iconButton('close', 'Close', closePop);
  close.classList.add('pop-close');
  el.append(close);
  document.body.append(el);
  const later = () => { clearTimeout(timer); timer = setTimeout(closePop, 5200); };
  el.addEventListener('pointerenter', () => clearTimeout(timer));
  el.addEventListener('pointerleave', later);
  later();
}
