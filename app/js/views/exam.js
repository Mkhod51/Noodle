import { h, icon, iconButton, toast } from '../dom.js';
import { clock, span } from '../exam.js';
import { longDate } from '../dates.js';
import { toInlineHtml } from '../markdown.js';
import { mark } from '../motion.js';
import { noodle } from '../noodle.js';
import { lostBy, numbered, papersOf, rubric, total } from '../paper.js';
import { createViewer, pageText } from '../pdf.js';
import { questionText } from '../questions.js';
import { bar, reveal } from '../widgets.js';
import { questionCard } from './documents.js';
import { workingBox } from './working.js';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const MAKERS = { gemini: 'Google', openai: 'OpenAI', claude: 'Anthropic' };
const LOW = 600;

// Sitting a past paper: choosing one, the paper with a clock and nothing else, adding your working, then the marks.
// `state.step` is which of those, and `state.result` is a result to show. Leaving the paper stops the clock until you are back.
export function examView({ mod, exams, progress, tutor, checked, go, back, state }) {
  const papers = papersOf(mod);
  const body = h('main', { class: 'exam-main' });
  const title = h('strong', {}, '');
  const tools = h('span', { class: 'exam-tools' });
  const el = h('div', { class: 'screen exam-screen' },
    h('header', { class: 'topbar drag' }, iconButton('left', 'Back', () => leave()), mark(title, 'title'), h('span', { class: 'fill' }), tools), body);
  let clean = () => {};
  let gone = false;
  // What a screen shows belongs to it, so the one before is taken down first.
  let turn = 0;
  const show = (name, { buttons = [], destroy = () => {} } = {}, ...content) => {
    clean();
    clean = destroy;
    title.textContent = name;
    tools.replaceChildren(...buttons);
    body.replaceChildren(...content.flat(Infinity).filter(Boolean));
    el.scrollTop = 0;
  };
  const read = (paper) => numbered(paper, (q) => questionText(mod, q));
  const sat = () => { const now = exams.sitting(); return now?.mod === mod.id ? now : null; };
  const paperOf = (file) => papers.find((p) => p.file === file);

  // Inside an exam, Back goes one step back first.
  function leave() {
    if (state.step === 'ready' || ['result', 'sitting'].includes(state.step)) choose();
    else if (state.step === 'working') sitting();
    else back();
  }

  // ---------- Which paper ----------
  function choose() {
    turn += 1;
    state.step = 'choose';
    const now = sat();
    const done = exams.results(mod);
    const row = (name, detail, press) => h('li', { class: 'file' }, h('button', { type: 'button', onclick: press }, h('span', {}, name, h('span', { class: 'soft exam-detail' }, detail)), icon('right', 14)));
    show('Sit a past paper', {},
      h('h1', {}, 'Sit a past paper'),
      h('p', { class: 'soft exam-intro' }, 'Against the clock, with no answers, hints or assistant. Write on paper. At the end you scan your working, and Noodle estimates your marks.'),
      now && paperOf(now.file) && h('button', { type: 'button', class: 'exam-on', onclick: sitting }, h('span', {}, h('strong', {}, now.name), h('span', { class: 'soft num' }, left(now))), h('span', { class: 'btn primary' }, 'Carry on')),
      papers.length ? h('ul', { class: 'files' }, papers.map((p) => {
        const last = done.find((r) => r.file === p.file && Object.values(r.marks).every((m) => m.got !== undefined));
        const detail = h('span', {}, plural(new Set(p.questions.map(({ q }) => q.id)).size, 'part'));
        // The same questions may be stored a part at a time, so they are counted once they are put together.
        read(p).then((list) => { detail.textContent = [plural(list.length, 'question'), last && `${percentOf(last, list)}% last time`].filter(Boolean).join(', '); });
        return row(p.name, detail, () => ready(p));
      })) : h('p', { class: 'soft' }, 'There are no past papers with questions in this module yet. Add one and set it up, and it shows up here.'),
      !papers.length && h('button', { type: 'button', class: 'btn exam-add', onclick: () => go({ view: 'setup', mod: mod.id }) }, 'Add files'),
      done.length > 0 && [h('h2', {}, 'Papers you’ve sat'), h('ul', { class: 'files' }, done.map((r) => row(r.name, longDate(r.day), () => result(r.id))))]);
  }
  const percentOf = (r, list) => { const t = total(list, r.marks, r.answer); return t.of ? Math.round((100 * t.got) / t.of) : 0; };
  const left = (now) => { const s = now.minutes * 60 - now.used; return s > 0 ? `${span(Math.ceil(s / 60))} left` : 'Time is up'; };

  // ---------- Before it starts ----------
  async function ready(paper) {
    const mine = ++turn;
    state.step = 'ready';
    const [list, said] = await Promise.all([read(paper), pageText(paper.file, 1).then(rubric, () => rubric(''))]);
    if (mine !== turn || gone) return;
    const of = total(list, {}, said.answer).of;
    const time = h('input', { type: 'number', min: '5', max: '360', step: '5', 'aria-label': 'Minutes', value: String(said.minutes || 120) });
    const start = () => {
      const minutes = Math.min(360, Math.max(5, Math.round(Number(time.value)) || said.minutes || 120));
      exams.begin(mod, paper, minutes);
      sitting();
    };
    show(paper.name, {},
      h('h1', {}, paper.name),
      h('p', { class: 'soft exam-intro' }, [plural(list.length, 'question'), said.answer && said.answer < list.length && `you answer ${said.answer}`, `${of} marks`].filter(Boolean).join(', ')),
      h('form', { class: 'exam-start', onsubmit: (e) => { e.preventDefault(); start(); } },
        h('label', {}, time, h('span', {}, 'minutes', h('span', { class: 'soft exam-detail' }, said.minutes ? 'What the paper allows' : 'The paper doesn’t say, so choose'))),
        h('button', { type: 'submit', class: 'btn primary big' }, 'Start')),
      exams.sitting() && h('p', { class: 'warn' }, `Starting this ends ${exams.sitting().name}, which you haven’t handed in.`),
      h('p', { class: 'soft' }, 'The clock stops if you leave the paper, and carries on when you come back.'));
  }

  // ---------- The paper ----------
  async function sitting() {
    const mine = ++turn;
    const now = sat();
    const paper = now && paperOf(now.file);
    if (!paper) { choose(); return; }
    state.step = 'sitting';
    const list = await read(paper);
    if (mine !== turn || gone) return;
    const viewer = createViewer(el);
    const time = h('strong', { class: 'num exam-clock', role: 'timer' });
    const pages = h('div', { class: 'doc' }, list.map((n) => h('section', { class: 'question' },
      h('header', {}, h('strong', {}, n.name), h('span', { class: 'soft num' }, plural(n.of, 'mark'))), viewer.crops(n.crops))));
    const rest = h('div', { class: 'exam-rest', hidden: true }, h('h2', {}, 'Paused'), h('p', { class: 'soft' }, 'The questions are hidden until you carry on.'), h('button', { type: 'button', class: 'btn primary', onclick: () => pause(false) }, 'Carry on'));
    const hold = h('button', { type: 'button', class: 'btn', onclick: () => pause(true) }, 'Pause');
    let paused = false;
    let told = now.used >= now.minutes * 60;
    const draw = () => {
      const { minutes, used } = exams.sitting();
      const over = minutes * 60 - used;
      time.textContent = clock(over);
      time.dataset.low = String(over < LOW);
      time.title = over < 0 ? 'Over the time' : 'Time left';
      if (over <= 0 && !told) { told = true; toast('Time’s up. Hand it in, or finish off and see how far over you went.'); }
    };
    function pause(on) {
      paused = on;
      if (on) exams.stop(); else exams.tick();
      pages.hidden = on;
      rest.hidden = !on;
      hold.hidden = on;
      if (!on) el.scrollTop = at;
      draw();
    }
    let at = 0;
    hold.addEventListener('pointerdown', () => { if (!paused) at = el.scrollTop; });
    const timer = setInterval(() => { if (!paused) { exams.tick(); draw(); } }, 1000);
    show(now.name, {
      buttons: [time, hold, h('button', { type: 'button', class: 'btn primary', onclick: () => handIn() }, 'Hand in')],
      destroy() { clearInterval(timer); exams.stop(); viewer.destroy(); },
    }, pages, rest);
    exams.tick();
    draw();
  }

  // ---------- The working ----------
  async function handIn() {
    const mine = ++turn;
    const now = sat();
    const paper = paperOf(now.file);
    state.step = 'working';
    exams.stop();
    const [list, said] = await Promise.all([read(paper), pageText(paper.file, 1).then(rubric, () => rubric(''))]);
    if (mine !== turn || gone) return;
    const key = (n) => n.number ?? n.name;
    const boxes = list.map((n) => workingBox(tutor, n.name, exams.working(key(n)), () => draw()));
    const count = () => list.filter((n) => exams.working(key(n)).text.trim()).length;
    const finish = (byHand) => {
      const id = exams.handIn(list, said.answer);
      if (!byHand) { tutor.wake(); exams.mark(id, mod, list); }
      result(id);
    };
    const go_ = h('button', { type: 'button', class: 'btn primary big', onclick: () => finish(false) }, 'Mark it');
    const own = h('button', { type: 'button', class: 'btn', onclick: () => finish(true) }, 'Mark it myself');
    const who = h('p', { class: 'soft' });
    const setUp = h('button', { type: 'button', class: 'btn', onclick: tutor.openSettings }, 'Settings');
    const draw = () => {
      const n = count();
      const busy = boxes.some((b) => b.busy());
      go_.disabled = !n || busy || !tutor.ready();
      own.disabled = busy;
      setUp.hidden = tutor.ready();
      who.textContent = !tutor.ready() ? 'The study assistant isn’t set up, so Noodle can’t read or mark your working. You can mark it yourself beside the answers.'
        : `${n ? `Working for ${n} of ${plural(list.length, 'question')}. ` : ''}${tutor.who() === 'mac' ? 'It’s marked on this Mac, and nothing you wrote leaves it.' : `Your working is sent to ${MAKERS[tutor.who()]} to be marked.`}`;
    };
    const off = tutor.watch(draw);
    show(now.name, {
      buttons: [h('button', { type: 'button', class: 'btn', onclick: sitting }, 'Back to the paper')],
      destroy() { off(); boxes.forEach((b) => b.destroy()); },
    },
    h('h1', {}, 'Add your working'),
    h('p', { class: 'soft exam-intro' }, `Put your working under its question, every part of it together. Leave out the ones you didn’t do.${said.answer && said.answer < list.length ? ` The first ${said.answer} you answered count.` : ''} Noodle forgets your working when it closes, so keep the paper.`),
    list.map((n, i) => h('section', { class: 'exam-working' }, h('header', {}, h('strong', {}, n.name), h('span', { class: 'soft num' }, plural(n.of, 'mark'))), boxes[i].el)),
    h('div', { class: 'exam-finish' }, who, h('div', {}, go_, own, setUp)));
    draw();
  }

  // ---------- The marks ----------
  async function result(id) {
    const mine = ++turn;
    state.step = 'result';
    state.result = id;
    const first = exams.result(id);
    const paper = first && paperOf(first.file);
    if (!paper) { choose(); return; }
    // Questions may have been added since.
    const list = (await read(paper)).map((n) => ({ ...n, parts: n.parts.filter((p) => first.marks[p.q.id]).map((p) => ({ ...p, of: first.marks[p.q.id].of })) })).filter((n) => n.parts.length);
    for (const n of list) n.of = n.parts.reduce((sum, p) => sum + p.of, 0);
    if (mine !== turn || gone) return;
    const viewer = createViewer(el);
    const cards = [];
    const big = h('strong', { class: 'num exam-big' });
    const outOf = h('span', { class: 'soft exam-of' });
    const note = h('p', { class: 'soft', role: 'status' });
    const strand = noodle({ key: `exam/${id}`, percent: 0, width: 640 });
    const again = h('button', { type: 'button', class: 'btn', onclick: () => exams.mark(id, mod, list) }, 'Carry on marking');
    const stop = h('button', { type: 'button', class: 'btn', onclick: () => exams.stopMarking() }, 'Stop');
    const topics = h('ul', { class: 'exam-topics' });
    const topicsPart = reveal(false, h('h2', {}, 'Where the marks went'), topics);

    const rows = list.map((n) => {
      const sum = h('span', { class: 'soft num' });
      const parts = n.parts.map(({ q, sub, only, of }) => {
        const got = h('span', { class: 'num exam-got' });
        const why = h('div', { class: 'exam-why' });
        const step = (by, name, label) => iconButton(name, label, () => exams.setMark(id, q, (exams.result(id).marks[q.id].got ?? (by > 0 ? 0 : 1)) + by));
        const less = step(-1, 'minus', 'One mark fewer');
        const more = step(1, 'plus', 'One mark more');
        const inner = h('div', { class: 'exam-card' });
        const fold = reveal(false, inner);
        // Made the first time it is opened, as a paper has a lot of them.
        let card = null;
        const open = h('button', { type: 'button', class: 'btn quiet with-icon exam-open', 'aria-expanded': 'false', onclick: () => {
          const on = open.getAttribute('aria-expanded') !== 'true';
          if (on && !card) { card = questionCard(viewer, mod, q, progress, { onAnswered: () => card.sync(), tutor, checked }); cards.push(card); inner.append(card.el); }
          open.setAttribute('aria-expanded', String(on));
          fold.show(on);
        } }, icon('right', 14), 'Question and answer');
        let was = null;
        const row = h('div', { class: 'exam-part' }, h('div', { class: 'exam-line' }, h('span', { class: 'exam-only' }, only && n.parts.length > 1 ? only : ''), h('span', { class: 'exam-where' }, sub.name), less, got, more), why, open, fold);
        return { q, draw(m, busy) {
          got.textContent = m.got === undefined ? `– of ${of}` : `${m.got} of ${of}`;
          less.disabled = m.got === 0;
          more.disabled = m.got === of;
          row.dataset.lost = String(m.got !== undefined && m.got < of);
          const text = m.mine ? 'Your own mark.' : !m.tried ? 'Left out.' : m.got === undefined ? (m.unsure ? 'Noodle couldn’t mark this one. Compare it with the answer and give it your own.' : busy ? 'Not marked yet.' : 'Not marked.') : m.why || (m.got === of ? '' : 'It didn’t say what was missing.');
          const all = [text, q.unchecked && m.tried && !m.mine && m.got !== undefined && 'The answer it was marked against hasn’t been checked yet.', m.mine && m.why].filter(Boolean).join(' ');
          if (all !== was) { was = all; why.innerHTML = toInlineHtml(all); why.hidden = !all; }
        }, el: row };
      });
      return { n, parts, sum, el: h('section', { class: 'exam-question' }, h('header', {}, h('h3', {}, n.name), sum), parts.map((p) => p.el)) };
    });

    let drawn = '';
    const draw = () => {
      const now = exams.result(id);
      if (!now) return;
      const busy = exams.marking(id);
      const all = total(list, now.marks, now.answer);
      const unmarked = list.flatMap((n) => n.parts).filter((p) => now.marks[p.q.id].got === undefined).length;
      const took = `It took ${span(Math.max(1, Math.round(now.used / 60)))} of ${span(now.minutes)}.`;
      big.textContent = String(all.got);
      outOf.textContent = `of ${all.of}${busy ? ' so far' : ''}`;
      strand.set(all.of ? (100 * all.got) / all.of : 0);
      const why = exams.trouble(id);
      note.textContent = busy ? `Marking. ${plural(unmarked, 'part')} to go.`
        : why ? `${tutor.problem(why)} ${plural(unmarked, 'part')} not marked.`
          : unmarked ? `${plural(unmarked, 'part')} still need${unmarked === 1 ? 's' : ''} a mark. Compare your working with the answer and use the plus and minus. ${took}`
            : `An estimate, as the marking can be wrong. Change any mark you don’t agree with. ${took}`;
      stop.hidden = !busy;
      again.hidden = busy || !unmarked || !exams.canMark(id) || !tutor.ready() || list.every((n) => n.parts.every((p) => now.marks[p.q.id].got !== undefined || now.marks[p.q.id].unsure));
      for (const r of rows) {
        r.parts.forEach((p) => p.draw(now.marks[p.q.id], busy));
        const counts = all.counted.includes(r.n);
        r.sum.textContent = counts ? `${r.n.parts.reduce((s, p) => s + (now.marks[p.q.id].got || 0), 0)} of ${r.n.of}` : 'Doesn’t count towards the total';
        r.el.dataset.counts = String(counts);
      }
      const lost = lostBy(all.counted, now.marks).filter((t) => t.lost > 0);
      topicsPart.show(lost.length > 0 && !busy);
      // The same rows stay, so nothing moves when nothing is new.
      const key = JSON.stringify(lost.map((t) => [t.topic.id, t.got, t.of]));
      if (key === drawn) return;
      drawn = key;
      topics.replaceChildren(...lost.map((t) => h('li', {}, h('div', { class: 'exam-topic' }, h('strong', {}, t.topic.name), h('span', { class: 'soft num' }, `${plural(t.lost, 'mark')} lost of ${t.of}`)), bar(t.of ? (100 * t.got) / t.of : 0),
        h('div', { class: 'exam-subs' }, t.subs.map((sub) => h('button', { type: 'button', class: 'btn quiet with-icon', onclick: () => go({ view: 'study', mod: mod.id, sub: sub.id }) }, sub.name, icon('right', 12)))))));
    };
    const offs = [exams.watch(draw), tutor.watch(draw)];
    show(first.name, { buttons: [h('button', { type: 'button', class: 'btn', onclick: () => ready(paper) }, 'Sit it again')], destroy() { offs.forEach((off) => off()); cards.forEach((c) => c.destroy()); viewer.destroy(); } },
      h('section', { class: 'exam-score' }, h('div', {}, big, outOf), strand, h('div', { class: 'exam-note' }, note, stop, again)),
      topicsPart, h('h2', {}, 'Question by question'), rows.map((r) => r.el));
    draw();
  }

  if (state.step === 'result' && exams.result(state.result)) result(state.result);
  else if (state.step === 'working' && sat()) handIn();
  else if (sat() && state.step !== 'choose') sitting();
  else choose();

  return { el, destroy() { gone = true; turn += 1; clean(); } };
}
