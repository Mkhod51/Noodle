import { h, icon, iconButton } from '../dom.js';
import { motion } from '../motion.js';
import { advance, hideStars, scrollStep, splitBlocks } from '../stream.js';
import { bar, reveal } from '../widgets.js';
import { toHtml, toReplyHtml } from '../markdown.js';
import { HEARING, KINDS, SCANNING, readable } from '../tutor.js';
import { extractHints, insert } from '../listen.js';
import { byLine, photosIn, place as placeScan } from '../scan.js';
import { gb, partState, roomFor, soFar, timeLeft } from '../settings.js';

const TEXT = {
  question: { place: 'Type your working, or ask anything', quick: ['check', 'hint'], scans: true },
  quiz: { place: 'Ask about this question', quick: ['hint', 'why'] },
  page: { place: 'Ask about this page', quick: ['explain'] },
  lecture: { place: 'Ask about this lecture', quick: ['minute', 'slide'] },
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
      waiting: part !== 'model' && mac.model.busy ? 'Next, after the model.' : 'Starting…',
      checking: 'Checking the download…',
      downloading: `${soFar(now)}${long && `. ${long}`}`,
      ready,
    }[state];
    if (said.textContent !== text) said.textContent = text;
    said.hidden = !text;
    progress.set((now.got / now.size) * 100);
    track.show(busy || (state === 'paused'));
    act.textContent = busy ? 'Pause' : state === 'new' ? get(now) : state === 'paused' ? 'Carry on' : state === 'space' && !now.why ? get(now) : 'Try again';
    act.hidden = state === 'ready' || (state === 'waiting' && part !== 'model');
  };
  return el;
}

// Lectures always go to the free model, whoever answers everything else.
const LECTURES = 'Lectures only go to the free model on your Mac';

// A conversation with the study assistant. `prompt` is question, quiz, page or lecture, and about() finds what it is about.
// It closes with destroy(), but a reply that is on its way still arrives.
// `offers(kind)` can hold back a button that makes no sense yet. Call sync() when that changes.
export function askBox({ tutor, key, prompt, about, hints, offers = () => true }) {
  const chat = tutor.chat(key);
  const { place, quick, scans = false } = TEXT[prompt];
  const lecture = prompt === 'lecture';
  // Everywhere but under a question, the conversation scrolls inside its own panel.
  const panel = prompt === 'page' || lecture;
  let quoted = '';
  let wantsSight = false;
  // The microphone, while it is on.
  let hearing = null;
  // The scan, from pressing the button until the last page is read.
  let scanning = null;

  const box = h('textarea', { rows: lecture ? '1' : '2', placeholder: place, 'aria-label': place, spellcheck: 'false' });
  const send = async (kind, text, quote = quoted) => {
    if (chat.busy) return;
    // The last words said are still on their way.
    if (hearing) { await hearing.stop(); if (chat.busy) return; }
    if (scanning) return;
    text ??= box.value.trim();
    // There is no slide to explain without the part that sees it, so offer that instead.
    if (kind === 'slide' && !tutor.mac()?.pages.ready) { wantsSight = true; drawWho(); return; }
    if (!text && (kind === 'ask' || kind === 'check')) { box.focus(); return; }
    setQuote('');
    if (wantsSight) { wantsSight = false; drawWho(); }
    chat.send(prompt, { kind, text, quote, scanned: chat.scans.length > 0 }, about);
  };
  box.addEventListener('input', () => { hearing?.cancel(); chat.draft = box.value; if (!box.value.trim() && !scanning) chat.scans = []; drawScan(); });
  box.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(chat.scans.length ? 'check' : 'ask'); }
    if (e.key === 'Escape' && !e.isComposing) { e.stopPropagation(); if (scanning) scanning.cancel(); else if (hearing) hearing.stop(); else box.blur(); }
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
  const allow = h('button', { type: 'button', class: 'btn', onclick: () => tutor.allow() }, 'Open System Settings');
  const problemRow = reveal(false, h('div', { class: 'ask-row' }, problem, allow, settings, again));

  const over = h('button', { type: 'button', class: 'btn plain', onclick: () => chat.clear() }, 'Start over');
  const stop = h('button', { type: 'button', class: 'btn', onclick: () => chat.stop() }, 'Stop');
  const go = h('button', { type: 'button', class: lecture ? 'btn primary' : 'btn', onclick: () => send('ask') }, 'Ask');
  const quicks = quick.map((kind) => h('button', { type: 'button', class: 'btn', onclick: () => send(kind) }, KINDS[kind]));

  // While it listens, the microphone's button is as many bars as this, each as tall as the voice was a moment ago.
  const BARS = 7;
  const bars = Array.from({ length: BARS }, () => h('i'));
  const mic = iconButton('mic', 'Say it instead of typing', () => (hearing ? hearing.stop() : hear()), { onpointerdown: (e) => e.preventDefault() });
  mic.classList.add('mic');
  mic.append(h('span', { class: 'mic-bars', 'aria-hidden': 'true' }, bars));
  function micShows(state) {
    if (state) mic.dataset.state = state; else delete mic.dataset.state;
    mic.setAttribute('aria-pressed', String(!!state));
    mic.title = state === 'finishing' ? 'Finishing' : state ? 'Stop listening' : 'Say it instead of typing';
    mic.setAttribute('aria-label', mic.title);
    box.placeholder = state === 'listening' ? 'Listening…' : place;
  }
  function hear() {
    scanning?.cancel();
    box.focus({ preventScroll: true });
    if (HEARING[chat.problem]) { chat.problem = null; drawProblem(); }
    const before = box.value.slice(0, box.selectionStart);
    const after = box.value.slice(box.selectionEnd);
    const loud = Array(BARS).fill(0);
    micShows('starting');
    const words = hints ? extractHints(hints()) : [];
    hearing = tutor.listen({
      hints: words,
      onStart: () => micShows('listening'),
      onText(said) {
        const now = insert(before, said, after);
        chat.draft = box.value = now.text;
        box.setSelectionRange(now.end, now.end);
        box.scrollTop = box.scrollHeight;
      },
      onLoud(level) {
        loud.push(level);
        loud.shift();
        bars.forEach((bar, i) => { bar.style.setProperty('--loud', loud[i].toFixed(2)); });
      },
      onStop: () => micShows('finishing'),
      onEnd(why) {
        hearing = null;
        micShows(null);
        if (why) { Object.assign(chat, { problem: why === 'other' ? 'hearing' : why, failed: null }); drawProblem(); }
      },
    });
  }

  // Handwriting, from the iPhone's scanner or a photo. What was read goes in the box, and is shown as maths above it to look over.
  const pictures = h('div', { class: 'scan-pictures' });
  const scanSaid = h('p', { class: 'soft', role: 'status' });
  const scanText = h('div', { class: 'written scan-text' });
  const scanRow = reveal(false, h('div', { class: 'scan' }, pictures, h('div', { class: 'scan-side' }, scanSaid, scanText)));
  const scanButton = scans && iconButton('scan', 'Scan your working with your iPhone', () => (scanning ? scanning.cancel() : scan((job) => job.phone())), { onpointerdown: (e) => e.preventDefault() });
  let scanState = null;
  function drawScan() {
    if (!scans) return;
    const read = chat.scans.length > 0 && !!box.value.trim();
    scanButton.classList.toggle('scanning', !!scanning);
    scanButton.title = scanning ? 'Stop scanning' : 'Scan your working with your iPhone';
    scanButton.setAttribute('aria-label', scanButton.title);
    if (scanning || read) {
      pictures.hidden = !chat.scans.length;
      if (pictures.children.length !== chat.scans.length) pictures.replaceChildren(...chat.scans.map((p, i) => h('img', { src: `data:image/jpeg;base64,${p}`, alt: `Page ${i + 1} of your working` })));
      scanSaid.textContent = !scanning ? 'Is this what you wrote? Fix anything misread in the box, then press Return to check it.'
        : { phone: 'Opening the scanner on your iPhone…', scanning: 'Point your iPhone at your page. It scans by itself, then tap Save.', reading: 'Reading your writing…' }[scanState];
      scanText.innerHTML = read ? toHtml(byLine(scanning ? readable(box.value, false) : box.value)) : '';
    }
    scanRow.show(!!scanning || read);
    const check = quicks[quick.indexOf('check')];
    check.classList.toggle('primary', read && !scanning);
    for (const b of quicks) b.disabled = chat.busy || !!scanning;
    go.disabled = !!scanning;
  }
  function scan(start) {
    if (chat.busy) return;
    // The model on this Mac needs its other part to see, so offer that first.
    if (tutor.who() === 'mac' && !tutor.mac()?.pages.ready) { wantsSight = true; drawWho(); return; }
    hearing?.cancel();
    if (HEARING[chat.problem] || SCANNING[chat.problem]) { chat.problem = null; drawProblem(); }
    const before = box.value.slice(0, box.selectionStart);
    const after = box.value.slice(box.selectionEnd);
    tutor.wake();
    // An ending can come before the starting has finished.
    let over = false;
    const job = tutor.scan({
      onState(state) { scanState = state; drawScan(); },
      onPicture(picture) { chat.scans = [...chat.scans, picture]; drawScan(); },
      onText(text) {
        const now = placeScan(before, text, after);
        chat.draft = box.value = now.text;
        box.setSelectionRange(now.end, now.end);
        drawScan();
      },
      onEnd(why) {
        over = true;
        scanning = null;
        if (!box.value.trim()) chat.scans = [];
        if (why) { Object.assign(chat, { problem: why === 'other' ? 'scanning' : why, failed: null, who: tutor.who() }); drawProblem(); }
        drawScan();
        if (el.isConnected) { box.focus({ preventScroll: true }); setTimeout(() => form.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 260); }
      },
    });
    scanning = job;
    start(job);
    if (over) scanning = null;
    drawScan();
  }
  const takePhotos = (e, data) => {
    const photos = scans && tutor.ready() ? photosIn(data) : [];
    if (!photos.length) return;
    e.preventDefault();
    scan((job) => job.photos(photos));
  };

  // Who is answering, so it is clear whether what you ask leaves the Mac.
  const whoButton = h('button', { type: 'button', class: 'btn plain ask-who', onclick: tutor.openSettings });

  // What stands where the box will be, while there is nobody to ask.
  const needs = h('p', { class: 'soft' });
  const needsButton = h('button', { type: 'button', class: 'btn', onclick: tutor.openSettings });
  const needsRow = h('div', { class: 'ask-row' }, needs, needsButton);
  const modelRow = partRow(tutor, 'model', {
    idle: (part, free) => `It’s a ${gb(part.size)} download, once.${free ? ` You have ${gb(free)} free.` : ''}`,
    extra: h('button', { type: 'button', class: 'btn plain', onclick: tutor.openSettings }, lecture ? 'Settings' : 'Use an API key instead'),
  });
  const macBlock = h('div', { class: 'ask-mac' }, h('p', {}, lecture ? `${LECTURES}, and it isn’t here yet.` : 'The study assistant can run on your Mac, free.'), modelRow);
  needsRow.hidden = macBlock.hidden = true;
  const setupRow = reveal(false, h('div', {}, needsRow, macBlock));
  setupRow.classList.add('ask-clip');

  // The model can read a page's words before it has the part that sees it.
  const pagesRow = (panel || scans) && partRow(tutor, 'pages', { idle: () => '', get: (part) => `Let it ${scans ? 'read handwriting' : `see the ${lecture ? 'slide' : 'page'}`}, ${gb(part.size)}` });
  const seeRow = pagesRow && reveal(false, h('div', { class: 'ask-see' }, h('p', { class: 'soft' }, scans ? 'It needs one more download, once, before it can read your handwriting.' : lecture
    ? 'It can’t see the slide without one more download. It can still answer from what’s said.'
    : 'It can only read this page’s words, so formulas may come out garbled.'), pagesRow));

  const log = h('div', { class: 'ask-log', 'aria-live': 'polite' });
  const logRow = reveal(false, log);
  const notice = h('p', { class: 'soft' });
  const noticeRow = reveal(false, notice);
  const whereRow = reveal(false, h('p', { class: 'soft' }, `${LECTURES}.`));
  // Over a lecture, Start over goes in the card's header, and who answers never changes.
  const form = lecture
    ? h('div', { class: 'ask-form' }, seeRow, whereRow, noticeRow, h('div', { class: 'ask-buttons' }, quicks), h('div', { class: 'ask-line' }, box, mic, stop, go))
    : h('div', { class: 'ask-form' }, seeRow, quoteRow, scanRow, box, h('div', { class: 'ask-buttons' }, quicks, over, h('span', { class: 'ask-send' }, whoButton, scanButton, mic, stop, go)));
  if (scans) {
    form.addEventListener('paste', (e) => takePhotos(e, e.clipboardData));
    form.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); });
    form.addEventListener('drop', (e) => takePhotos(e, e.dataTransfer));
  }
  const formRow = reveal(false, form);
  formRow.classList.add('ask-clip');
  const el = h('div', { class: `ask ask-${prompt}` }, logRow, problemRow, setupRow, formRow);

  // Each message is drawn once, and only a reply that is still arriving is drawn again.
  const drawn = [];
  const scanned = (text) => { const words = h('div', { class: 'written scan-text' }); words.innerHTML = toHtml(byLine(text)); return words; };
  const bubble = (turn) => h('div', { class: 'ask-me' },
    h('span', { class: 'soft' }), turn.quote && h('span', { class: 'soft ask-said' }, `“${turn.quote}”`), lecture && KINDS[turn.kind] && h('span', {}, KINDS[turn.kind]), turn.text && (turn.scanned ? scanned(turn.text) : h('span', {}, turn.text)));
  function drawTurn(i, dt) {
    const turn = chat.turns[i];
    const last = i === chat.turns.length - 1;
    const live = chat.busy && last;
    let old = drawn[i];
    if (old?.turn !== turn) {
      clearTimeout(old?.waking);
      old?.el.remove();
      const shown = turn.role === 'model' ? readable(turn.text, !live).length : 0;
      old = drawn[i] = {
        turn,
        el: turn.role === 'user' ? bubble(turn) : h('div', { class: 'ask-reply' }, h('div', { class: 'written' })),
        blocks: [],
        blockEls: [],
        shown,
        waiting: false,
      };
      log.append(old.el);
    }
    if (turn.role === 'user') {
      const kind = old.el.firstChild;
      // The time takes a moment to arrive, so its line is there from the start.
      if (lecture) kind.textContent = turn.label || '\u00a0';
      else kind.textContent = turn.kind === 'explain' && turn.label ? `Explain ${turn.label.toLowerCase()}` : KINDS[turn.kind] || turn.label || '';
      kind.hidden = !kind.textContent;
      return false;
    }
    const full = readable(turn.text, !live && !turn.cut);
    const pace = motion() !== 'none' && last && turn.cut !== 'stopped';
    old.shown = pace ? advance(old.shown, full, dt) : full.length;
    const catchingUp = old.shown < full.length;
    const shownText = catchingUp ? hideStars(full.slice(0, Math.floor(old.shown))) : full;
    const cut = catchingUp ? '' : (turn.cut || '');
    const waiting = !shownText.trim();
    if (old.shownText === shownText && old.cut === cut && old.waiting === waiting) return catchingUp;
    old.shownText = shownText;
    const words = old.el.firstChild;
    const blocks = splitBlocks(shownText);
    if (blocks.length) {
      if (old.waiting) {
        clearTimeout(old.waking);
        words.replaceChildren();
        old.waiting = false;
      }
      while (old.blockEls.length > blocks.length) old.blockEls.pop().remove();
      for (let b = 0; b < blocks.length; b++) {
        if (old.blocks[b] === blocks[b]) continue;
        old.blocks[b] = blocks[b];
        if (!old.blockEls[b]) {
          const blockEl = h('div', { class: live || catchingUp ? 'ask-block ask-block-in' : 'ask-block' });
          blockEl.innerHTML = toReplyHtml(blocks[b]);
          words.append(blockEl);
          old.blockEls[b] = blockEl;
        } else {
          old.blockEls[b].innerHTML = toReplyHtml(blocks[b]);
        }
      }
      old.blocks.length = blocks.length;
    } else if (!old.waiting) {
      old.waiting = true;
      old.blocks.length = 0;
      old.blockEls.length = 0;
      const dots = h('span', { class: 'ask-wait', role: 'status', 'aria-label': 'Thinking' }, h('i'), h('i'), h('i'));
      words.replaceChildren(dots);
      // The model on the Mac loads first, and thinks before it says anything, which takes a moment.
      clearTimeout(old.waking);
      old.waking = setTimeout(() => {
        if (dots.isConnected && tutor.askedOf(chat.turns[i - 1]) === 'mac') dots.append(h('span', { class: 'soft ask-waking' }, 'Working it out'));
      }, 4000);
    }
    if (old.cut !== cut) {
      old.cut = cut;
      old.el.querySelector('.ask-cut')?.remove();
      if (cut) old.el.append(h('p', { class: 'soft ask-cut' }, tutor.problem(cut, turn.who)));
    }
    return catchingUp;
  }

  // Follow the reply down as it grows, unless you scrolled away from the end of it.
  const scroller = () => (panel ? log : el.closest('.scroller'));
  const end = () => (panel ? log.scrollHeight - log.scrollTop - log.clientHeight : formRow.getBoundingClientRect().bottom - (scroller()?.getBoundingClientRect().bottom ?? 0));
  let turns = 0;
  let frame = 0;
  let lastTick = 0;
  let following = false;
  let scrolling = false;
  let lastScrollTop = 0;
  function schedule() {
    if (frame) return;
    frame = requestAnimationFrame((now) => {
      frame = 0;
      const dt = lastTick ? now - lastTick : 16.67;
      lastTick = now;
      draw(dt);
    });
  }
  function draw(dt = 0) {
    const place = scroller();
    const more = chat.turns.length > turns;
    if (more) {
      following = !!(place && el.isConnected);
      scrolling = false;
    } else if (place && el.isConnected) {
      if (scrolling && place.scrollTop < lastScrollTop - 2) {
        following = false;
        scrolling = false;
      } else if (!scrolling) {
        following = end() < 40;
      }
    } else {
      following = false;
      scrolling = false;
    }
    turns = chat.turns.length;
    let active = false;
    if (turns) {
      while (drawn.length > turns) {
        const gone = drawn.pop();
        clearTimeout(gone.waking);
        gone.el.remove();
      }
      chat.turns.forEach((_, i) => { if (drawTurn(i, dt)) active = true; });
    } else {
      // Slides away first, then goes.
      const old = drawn.splice(0);
      old.forEach((d) => clearTimeout(d.waking));
      setTimeout(() => old.forEach((d) => d.el.remove()), 260);
    }
    logRow.show(turns > 0);
    whereRow.show(lecture && !turns);
    drawProblem();
    if (box.value !== chat.draft) box.value = chat.draft;
    stop.hidden = !chat.busy;
    go.hidden = chat.busy;
    over.hidden = chat.busy || !turns;
    for (const b of quicks) b.disabled = chat.busy;
    if (scanButton) scanButton.disabled = chat.busy;
    drawScan();
    if (following && place && el.isConnected) {
      const gap = end() + (panel ? 0 : 16);
      if (gap > 0.5) {
        const step = motion() === 'none' || !dt ? gap : scrollStep(gap, dt);
        place.scrollTop += step;
        lastScrollTop = place.scrollTop;
        scrolling = gap - step > 0.5;
        if (scrolling) active = true;
      } else {
        scrolling = false;
      }
    }
    if (active) schedule();
    else lastTick = 0;
  }
  function drawProblem() {
    // While there is nobody to ask, what is shown instead already says why.
    const why = tutor.ready() ? chat.problem : null;
    if (why) {
      again.hidden = !chat.failed;
      allow.hidden = why !== 'mic';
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
        needs.textContent = lecture ? `${LECTURES}, and this copy of Noodle has no model in it.` : who === 'mac' ? 'This copy of Noodle has no model in it.' : `The study assistant needs your ${tutor.name(who)} API key.`;
        needsButton.textContent = lecture ? 'Settings' : who === 'mac' ? 'Use an API key instead' : 'Add it in Settings';
      }
    }
    setupRow.show(!ready);
    formRow.show(ready);
    const where = who === 'mac' ? 'Answered on your Mac' : `What you ask is sent to ${tutor.name(who)}`;
    whoButton.textContent = who === 'mac' ? 'On this Mac' : tutor.name(who);
    whoButton.title = `${where}. Change in Settings`;
    go.title = where;
    if (seeRow) {
      const unseen = ready && !!mac && !mac.pages.ready && (prompt === 'page' || wantsSight || !!(lecture && mac.pages.busy));
      if (unseen) pagesRow.draw();
      seeRow.show(unseen);
    }
  }

  const drawOffers = () => quicks.forEach((b, i) => { b.hidden = !offers(quick[i]); });
  drawOffers();

  const unwatchWho = tutor.watch(() => { drawWho(); drawProblem(); });
  drawWho();
  tutor.wake();
  const unwatch = chat.watch(schedule);
  draw();
  // An old conversation opens at its end.
  const toEnd = () => { log.scrollTop = log.scrollHeight; };
  if (turns && panel) requestAnimationFrame(toEnd);

  return {
    el,
    over,
    sync: drawOffers,
    toEnd,
    focus: () => box.focus({ preventScroll: true }),
    quote: setQuote,
    // Something to know about what it can see or hear, or '' for nothing.
    notice(text) { if (text) notice.textContent = text; noticeRow.show(!!text); },
    // Call before the panel moves or changes shape, then call what it returns. A conversation read to its end stays there.
    keepPlace() {
      const { scrollTop } = scroller();
      const there = end() < 40;
      return () => { scroller().scrollTop = there ? scroller().scrollHeight : scrollTop; };
    },
    destroy() { hearing?.cancel(); scanning?.cancel(); unwatch(); unwatchWho(); cancelAnimationFrame(frame); drawn.forEach((d) => clearTimeout(d.waking)); },
  };
}

// Opens and shuts a question's conversation. It is built the first time it opens.
export function askFold(options) {
  const { tutor, key } = options;
  const chat = tutor.chat(key);
  const inner = h('div');
  const body = reveal(false, inner);
  const button = h('button', { type: 'button', class: 'btn ask-open', title: options.prompt === 'quiz' ? 'Get a hint or ask anything' : 'Check your working, get a hint or ask anything' }, icon('ask', 14), 'Ask');
  let box = null;
  const show = (open) => {
    if (open && !box) { box = askBox(options); inner.append(box.el); }
    chat.open = open;
    button.setAttribute('aria-expanded', String(open));
    body.show(open);
  };
  button.addEventListener('click', () => { show(!chat.open); if (chat.open) box.focus(); });
  show(chat.open);
  return {
    button,
    body,
    sync: () => box?.sync(),
    // Shuts it and forgets what was said.
    reset() { show(false); chat.reset(); },
    destroy: () => box?.destroy(),
  };
}
