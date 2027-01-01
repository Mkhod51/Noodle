import { h } from '../dom.js';
import { reveal } from '../widgets.js';
import { unchecked } from '../setup/mac/checks.js';

const WHY = { memory: 'Your Mac ran out of memory, so the checks stopped.', nomodel: 'The free model isn’t here any more, so the checks stopped.' };

// How checking a module's quizzes and answers is going, with a way to pause it. Hidden when there is nothing to check.
// It looks after itself, and lets go once it is off the screen.
export function checksRow(setup, mod, { hasModel = () => true } = {}) {
  const said = h('span', { class: 'soft num', role: 'status' });
  const act = h('button', { type: 'button', class: 'btn', onclick: () => (setup.onMac.state.checking ? setup.onMac.stop() : setup.onMac.check()) });
  const row = reveal(false, h('div', { class: 'key checks-row' }, said, act));
  const draw = (first = false) => {
    const run = setup.onMac.state;
    const here = run.checking && run.code === mod.code;
    const left = here && run.left ? run.left : first || !here ? unchecked(row.mod || mod).length : 0;
    row.show(left > 0);
    if (!left) return;
    const things = `${left} quiz${left === 1 ? ' or answer' : 'zes and answers'}`;
    said.textContent = here ? `Checking quizzes and answers. ${left} left.`
      : run.checking ? `${things} to check, after ${run.code}.`
        : run.busy ? `${things} to check, once ${run.code} is set up.`
          : run.why || run.paused ? `${run.why ? WHY[run.why] || 'The checks stopped.' : 'Checks are paused.'} ${things} left.` : `${things} not checked yet.`;
    act.textContent = run.checking ? 'Pause' : 'Carry on';
    act.hidden = (run.busy && !run.checking) || !hasModel();
  };
  // A module is read again whenever it changes, and the newest copy knows what is left.
  row.now = (latest) => { row.mod = latest; draw(true); };
  let was = false;
  const stop = setup.onMac.watch(() => { if (row.isConnected) was = true; else if (was) { stop(); return; } draw(); });
  draw(true);
  return row;
}
