import { h, icon, iconButton } from '../dom.js';
import { bar, reveal } from '../widgets.js';
import { toReplyHtml } from '../markdown.js';
import { KINDS, readable } from '../tutor.js';
import { gb, partState, roomFor, soFar, timeLeft } from '../settings.js';

const TEXT = {
  question: { place: 'Type your working, or ask anything', quick: ['check', 'hint'] },
  page: { place: 'Ask about this page', quick: ['explain'] },
};

const trouble = (state, part, free) => ({
  space: `Not enough space. It needs ${gb(roomFor(part))} free and you have ${gb(free)}.`,
  offline: 'The download stopped. Check your connection.',
  broken: 'The download didn’t arrive in one piece, so it was thrown away.',
  other: 'The download didn’t work.',
})[state];

// One part of the free model: how far it has got, and the one thing to do about it next.
// `idle` is what to say before it is asked for, and `get` names the button that asks. Call draw() when anything changes.
export function partRow(tutor, part, { idle, get = () => 'Download', ready = 'Ready', extra = [] }) {
  const said = h('p', { class: 'soft num get-said' });
  const progress = bar(0, true);
  const track = reveal(false, h('div', { class: 'get-bar' }, progress));
  let busy = false;
  const act = h('button', { type: 'button', class: 'btn get-act', onclick: () => (busy ? tutor.pauseModel() : tutor.getModel(part)) });
  const el = h('div', { class: 'get' }, said, track, h('div', { class: 'get-buttons' }, act, extra));
  el.draw = () => {
    const mac = tutor.mac();
    const now = mac[part];
    let state = partState(now);
    // Say there isn't room before anything is pressed.
    if (state === 'new' && mac.free && mac.free < roomFor(now)) state = 'space';
    busy = ['waiting', 'checking', 'downloading'].includes(state);
    const long = state === 'downloading' ? timeLeft(tutor.left(part)) : '';
    const text = trouble(state, now, mac.free) ?? {
      new: idle(now, mac.free),
      paused: `Paused at ${soFar(now)}.`,
      waiting: part === 'pages' && mac.model.busy ? 'Next, after the model.' : 'Starting…',
      checking: 'Checking the download…',
      downloading: `${soFar(now)}${long && `. ${long}`}`,
      ready,
    }[state];
    if (said.textContent !== text) said.textContent = text;
    said.hidden = !text;
    progress.set((now.got / now.size) * 100);
    track.show(busy || (state === 'paused'));
    act.textContent = busy ? 'Pause' : state === 'new' ? get(now) : state === 'paused' ? 'Carry on' : state === 'space' && !now.why ? get(now) : 'Try again';
    act.hidden = state === 'ready' || (state === 'waiting' && part === 'pages');
  };
  return el;
}

// A conversation with the study assistant. `prompt` is question or page, and about() finds what it is about.
// It closes with destroy(), but a reply that is on its way still arrives.
export function askBox({ tutor, key, prompt, about }) {
  const chat = tutor.chat(key);
  const { place, quick } = TEXT[prompt];
  let quoted = '';

  const box = h('textarea', { rows: '2', placeholder: place, 'aria-label': place, spellcheck: 'false' });
  const send = (kind, text = box.value.trim(), quote = quoted) => {
    if (chat.busy) return;
    if (!text && (kind === 'ask' || kind === 'check')) { box.focus(); return; }
    setQuote('');
    chat.send(prompt, { kind, text, quote }, about);
  };
  box.addEventListener('input', () => { chat.draft = box.value; });
  box.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send('ask'); }
    if (e.key === 'Escape' && !e.isComposing) { e.stopPropagation(); box.blur(); }
  });

  const quoteText = h('span');
  const quoteRow = reveal(false, h('div', { class: 'ask-quote' }, quoteText, iconButton('close', 'Ask about the whole page instead', () => setQuote(''))));
  function setQuote(text) {
    quoted = text;
    if (text) quoteText.textContent = `“${text}”`;
    quoteRow.show(!!text);
  }

  const again = h('button', { type: 'button', class: 'btn', onclick: () => send(chat.failed.kind, chat.failed.text, chat.failed.quote) }, 'Try again');
  const settings = h('button', { type: 'button', class: 'btn', onclick: tutor.openSettings }, 'Settings');
  const problem = h('p', { class: 'soft', role: 'status' });
  const problemRow = reveal(false, h('div', { class: 'ask-row' }, problem, settings, again));

  const over = h('button', { type: 'button', class: 'btn plain', onclick: () => chat.clear() }, 'Start over');
  const stop = h('button', { type: 'button', class: 'btn', onclick: () => chat.stop() }, 'Stop');
  const go = h('button', { type: 'button', class: 'btn', onclick: () => send('ask') }, 'Ask');
  const quicks = quick.map((kind) => h('button', { type: 'button', class: 'btn', onclick: () => send(kind) }, KINDS[kind]));

  // The Mac's own dictation types into whatever is focused, so it needs no key and nothing recorded here.
  const mic = tutor.dictate && iconButton('mic', 'Dictate', async () => {
    box.focus({ preventScroll: true });
    const ok = await tutor.dictate();
    if (!ok) Object.assign(chat, { problem: 'dictation', failed: null });
    else if (chat.problem === 'dictation') chat.problem = null;
    draw();
  }, { onpointerdown: (e) => e.preventDefault() });

  // Who is answering, so it is clear whether what you ask leaves the Mac.
  const whoButton = h('button', { type: 'button', class: 'btn plain ask-who', onclick: tutor.openSettings });

  // What stands where the box will be, while there is nobody to ask.
  const needs = h('p', { class: 'soft' });
  const needsButton = h('button', { type: 'button', class: 'btn', onclick: tutor.openSettings });
  const needsRow = h('div', { class: 'ask-row' }, needs, needsButton);
  const modelRow = partRow(tutor, 'model', {
    idle: (part, free) => `It’s a ${gb(part.size)} download, once.${free ? ` You have ${gb(free)} free.` : ''}`,
    extra: h('button', { type: 'button', class: 'btn plain', onclick: tutor.openSettings }, 'Use an API key instead'),
  });
  const macBlock = h('div', { class: 'ask-mac' }, h('p', {}, 'The study assistant can run on your Mac, free.'), modelRow);
  needsRow.hidden = macBlock.hidden = true;
  const setupRow = reveal(false, h('div', {}, needsRow, macBlock));
  setupRow.classList.add('ask-clip');

  // The model can read a page's words before it has the part that sees it.
  const pagesRow = prompt === 'page' && partRow(tutor, 'pages', { idle: () => '', get: (part) => `Let it see the page, ${gb(part.size)}` });
  const seeRow = pagesRow && reveal(false, h('div', { class: 'ask-see' }, h('p', { class: 'soft' }, 'It can only read this page’s words, so formulas may come out garbled.'), pagesRow));

  const log = h('div', { class: 'ask-log', 'aria-live': 'polite' });
  const logRow = reveal(false, log);
  const form = h('div', { class: 'ask-form' }, seeRow, quoteRow, box, h('div', { class: 'ask-buttons' }, quicks, over, h('span', { class: 'ask-send' }, whoButton, mic, stop, go)));
  const formRow = reveal(false, form);
  formRow.classList.add('ask-clip');
  const el = h('div', { class: `ask ask-${prompt}` }, logRow, problemRow, setupRow, formRow);

  // Each message is drawn once, and only a reply that is still arriving is drawn again.
  const drawn = [];
  const bubble = (turn) => h('div', { class: 'ask-me' },
    h('span', { class: 'soft' }), turn.quote && h('span', { class: 'soft ask-said' }, `“${turn.quote}”`), turn.text && h('span', {}, turn.text));
  function drawTurn(i) {
    const turn = chat.turns[i];
    let old = drawn[i];
    if (old?.turn !== turn) {
      old?.el.remove();
      old = drawn[i] = { turn, el: turn.role === 'user' ? bubble(turn) : h('div', { class: 'ask-reply' }, h('div', { class: 'written' })) };
      log.append(old.el);
    }
    if (turn.role === 'user') {
      const kind = old.el.firstChild;
      kind.textContent = turn.kind === 'explain' && turn.label ? `Explain ${turn.label.toLowerCase()}` : KINDS[turn.kind] || turn.label || '';
      kind.hidden = !kind.textContent;
      return;
    }
    const live = chat.busy && i === chat.turns.length - 1;
    const now = `${live}${turn.cut || ''}${turn.text}`;
    if (old.now === now) return;
    old.now = now;
    const words = old.el.firstChild;
    const text = readable(turn.text, !live);
    if (text.trim()) words.innerHTML = toReplyHtml(text);
    else {
      const dots = h('span', { class: 'ask-wait', role: 'status', 'aria-label': 'Thinking' }, h('i'), h('i'), h('i'));
      words.replaceChildren(dots);
      // The model on the Mac loads first, and thinks before it says anything, which takes a moment.
      clearTimeout(old.waking);
      old.waking = setTimeout(() => {
        if (dots.isConnected && tutor.askedOf(chat.turns[i - 1]) === 'mac') dots.append(h('span', { class: 'soft ask-waking' }, 'Working it out'));
      }, 4000);
    }
    old.el.querySelector('.ask-cut')?.remove();
    if (turn.cut) old.el.append(h('p', { class: 'soft ask-cut' }, tutor.problem(turn.cut, turn.who)));
  }

  // Follow the reply down as it grows, unless you scrolled away from the end of it.
  const scroller = () => (prompt === 'page' ? log : el.closest('.scroller'));
  const end = () => (prompt === 'page' ? log.scrollHeight - log.scrollTop - log.clientHeight : formRow.getBoundingClientRect().bottom - (scroller()?.getBoundingClientRect().bottom ?? 0));
  let turns = 0;
  function draw() {
    const place = scroller();
    const more = chat.turns.length > turns;
    const follow = place && el.isConnected && (more || end() < 40);
    turns = chat.turns.length;
    if (turns) {
      while (drawn.length > turns) drawn.pop().el.remove();
      chat.turns.forEach((_, i) => drawTurn(i));
    } else {
      // Slides away first, then goes.
      const old = drawn.splice(0);
      setTimeout(() => old.forEach((d) => d.el.remove()), 260);
    }
    logRow.show(turns > 0);
    drawProblem();
    if (box.value !== chat.draft) box.value = chat.draft;
    stop.hidden = !chat.busy;
    go.hidden = chat.busy;
    over.hidden = chat.busy || !turns;
    for (const b of quicks) b.disabled = chat.busy;
    if (follow && end() > 0) place.scrollTop += end() + (prompt === 'page' ? 0 : 16);
  }
  function drawProblem() {
    // While there is nobody to ask, what is shown instead already says why.
    const why = tutor.ready() ? chat.problem : null;
    if (why) {
      again.hidden = !chat.failed;
      problem.textContent = tutor.problem(why, chat.who);
      settings.hidden = !(['nokey', 'key', 'locked', 'credit', 'nomodel', 'engine'].includes(why) || (chat.who === 'mac' && ['memory', 'busy'].includes(why)));
      // It opens above the box, so keep the buttons under the box in view.
      if (el.isConnected && problemRow.dataset.open !== 'true') setTimeout(() => form.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 260);
    }
    problemRow.show(!!why);
  }

  // Who answers can be changed, and the model can arrive, while this is on screen.
  function drawWho() {
    const who = tutor.who();
    const ready = tutor.ready();
    const mac = who === 'mac' ? tutor.mac() : null;
    // What is sliding shut is left as it was.
    if (!ready) {
      needsRow.hidden = !!mac;
      macBlock.hidden = !mac;
      if (mac) modelRow.draw();
      else {
        needs.textContent = who === 'mac' ? 'This copy of Noodle has no model in it.' : `The study assistant needs your ${tutor.name(who)} API key.`;
        needsButton.textContent = who === 'mac' ? 'Use an API key instead' : 'Add it in Settings';
      }
    }
    setupRow.show(!ready);
    formRow.show(ready);
    const where = who === 'mac' ? 'Answered on your Mac' : `What you ask is sent to ${tutor.name(who)}`;
    whoButton.textContent = who === 'mac' ? 'On this Mac' : tutor.name(who);
    whoButton.title = `${where}. Change in Settings`;
    go.title = where;
    if (seeRow) {
      const unseen = ready && !!mac && !mac.pages.ready;
      if (unseen) pagesRow.draw();
      seeRow.show(unseen);
    }
  }

  let frame = 0;
  const unwatchWho = tutor.watch(() => { drawWho(); drawProblem(); });
  drawWho();
  tutor.wake();
  const unwatch = chat.watch(() => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; draw(); }); });
  draw();
  // An old conversation opens at its end.
  if (turns && prompt === 'page') requestAnimationFrame(() => { log.scrollTop = log.scrollHeight; });

  return {
    el,
    focus: () => box.focus({ preventScroll: true }),
    quote: setQuote,
    // Call before the panel moves or changes shape, then call what it returns. A conversation read to its end stays there.
    keepPlace() {
      const { scrollTop } = scroller();
      const there = end() < 40;
      return () => { scroller().scrollTop = there ? scroller().scrollHeight : scrollTop; };
    },
    destroy() { unwatch(); unwatchWho(); cancelAnimationFrame(frame); drawn.forEach((d) => clearTimeout(d.waking)); },
  };
}

// Opens and shuts a question's conversation. It is built the first time it opens.
export function askFold(options) {
  const { tutor, key } = options;
  const chat = tutor.chat(key);
  const inner = h('div');
  const body = reveal(false, inner);
  const button = h('button', { type: 'button', class: 'btn ask-open', title: 'Check your working, get a hint or ask anything' }, icon('ask', 14), 'Ask');
  let box = null;
  const show = (open) => {
    if (open && !box) { box = askBox(options); inner.append(box.el); }
    chat.open = open;
    button.setAttribute('aria-expanded', String(open));
    body.show(open);
  };
  button.addEventListener('click', () => { show(!chat.open); if (chat.open) box.focus(); });
  show(chat.open);
  return { button, body, destroy: () => box?.destroy() };
}
