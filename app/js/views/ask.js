import { h, icon, iconButton } from '../dom.js';
import { reveal } from '../widgets.js';
import { toReplyHtml } from '../markdown.js';
import { KINDS, PROBLEMS, readable } from '../tutor.js';

const TEXT = {
  question: { place: 'Type your working, or ask anything', quick: ['check', 'hint'] },
  page: { place: 'Ask about this page', quick: ['explain'] },
};

// A conversation with the study assistant. `prompt` is question or page, and about() finds what it is about.
// It closes with destroy(), but a reply that is on its way still arrives.
export function askBox({ tutor, key, prompt, about }) {
  if (!tutor.ready()) {
    return { el: h('div', { class: `ask ask-${prompt}` }, h('div', { class: 'ask-row' },
      h('p', { class: 'soft' }, 'The study assistant needs your Gemini API key.'),
      h('button', { type: 'button', class: 'btn', onclick: tutor.openSettings }, 'Add it in Settings'))), focus() {}, quote() {}, keepPlace: () => () => {}, destroy() {} };
  }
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

  const log = h('div', { class: 'ask-log', 'aria-live': 'polite' });
  const logRow = reveal(false, log);
  const form = h('div', { class: 'ask-form' }, quoteRow, box, h('div', { class: 'ask-buttons' }, quicks, over, h('span', { class: 'ask-send' }, mic, stop, go)));
  const el = h('div', { class: `ask ask-${prompt}` }, logRow, problemRow, form);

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
    else words.replaceChildren(h('span', { class: 'ask-wait', role: 'status', 'aria-label': 'Thinking' }, h('i'), h('i'), h('i')));
    old.el.querySelector('.ask-cut')?.remove();
    if (turn.cut) old.el.append(h('p', { class: 'soft ask-cut' }, PROBLEMS[turn.cut]));
  }

  // Follow the reply down as it grows, unless you scrolled away from the end of it.
  const scroller = () => (prompt === 'page' ? log : el.closest('.scroller'));
  const end = () => (prompt === 'page' ? log.scrollHeight - log.scrollTop - log.clientHeight : form.getBoundingClientRect().bottom - (scroller()?.getBoundingClientRect().bottom ?? 0));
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
    if (chat.problem) {
      again.hidden = !chat.failed;
      problem.textContent = PROBLEMS[chat.problem];
      settings.hidden = !['key', 'locked'].includes(chat.problem);
      // It opens above the box, so keep the buttons under the box in view.
      if (el.isConnected && problemRow.dataset.open !== 'true') setTimeout(() => form.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 260);
    }
    problemRow.show(!!chat.problem);
    if (box.value !== chat.draft) box.value = chat.draft;
    stop.hidden = !chat.busy;
    go.hidden = chat.busy;
    over.hidden = chat.busy || !turns;
    for (const b of quicks) b.disabled = chat.busy;
    if (follow && end() > 0) place.scrollTop += end() + (prompt === 'page' ? 0 : 16);
  }
  let frame = 0;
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
    destroy() { unwatch(); cancelAnimationFrame(frame); },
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
