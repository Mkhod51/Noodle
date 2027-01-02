import { h, icon, iconButton, toast } from '../dom.js';
import { bar, reveal, tick } from '../widgets.js';
import { toHtml } from '../markdown.js';
import { KINDS, titleOf } from '../setup/kinds.js';
import { pairOf } from '../setup/steps.js';
import { fixPrompt, SIZES } from '../setup/engine.js';
import { gb } from '../settings.js';
import { photosIn } from '../scan.js';
import { MOSTLY } from '../setup/reader.js';
import { partRow } from './ask.js';
import { checksRow } from './checks.js';
import { sayLeft } from '../setup/pace.js';

const button = (name, onclick, primary = false) => h('button', { type: 'button', class: primary ? 'btn primary' : 'btn', onclick }, name);
const soft = (...text) => h('p', { class: 'soft' }, ...text);
const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;

async function copy(text, done) {
  try { await navigator.clipboard.writeText(text); toast(done); } catch { toast('That couldn’t be copied'); }
}

// A line that opens to show more.
function fold(title, body, open = false) {
  const inner = reveal(open, h('div', { class: 'fold-body' }, body));
  const head = h('button', { type: 'button', class: 'fold', 'aria-expanded': String(open), onclick: () => {
    const now = head.getAttribute('aria-expanded') !== 'true';
    head.setAttribute('aria-expanded', String(now));
    inner.show(now);
  } }, icon('right', 14), title);
  const el = h('div', { class: 'setup-fold' }, head, inner);
  el.close = () => { if (head.getAttribute('aria-expanded') === 'true') head.click(); };
  return el;
}

// The parts of the download guide by title, such as "Moodle".
async function guideParts(setup) {
  const [, ...parts] = (await setup.downloading()).split(/^## /m);
  return new Map(parts.map((part) => {
    const [title, ...rest] = part.split('\n');
    const body = h('div', { class: 'written' });
    body.innerHTML = toHtml(rest.join('\n'));
    return [title, body];
  }));
}

// The ways to get a module's files. The student picks one at the start and can change it later.
const GET = [
  { id: 'have', name: 'I already have my files', about: 'They’re on this Mac, in a folder, a zip or as PDFs.', short: 'I have them' },
  { id: 'myself', name: 'I’ll download them myself', about: 'Steps for Moodle, Canvas, Blackboard and ordinary web pages.', short: 'Download them myself' },
  { id: 'ai', name: 'I’ll use AI to download them', about: 'Claude or ChatGPT goes through your module’s page in your browser and downloads everything.', short: 'Use AI to download them' },
  { id: 'scan', name: 'I’ll scan pages from a book or handout', about: 'With your iPhone, or from photos. They become a file like any other.', short: 'Scan pages' },
];

// First how, then a name. The rest is on the module's own setup page.
export function addView({ go, back, reload, progress, state }) {
  const main = h('main', { class: 'settings-main' });
  const choose = () => main.replaceChildren(h('section', {}, h('h2', {}, 'How will you get its files?'), soft('Noodle works from your module’s notes, problem sheets and past papers.'),
    h('div', { class: 'get-choices' }, GET.map((w) => h('button', { type: 'button', onclick: () => go({ view: 'add', way: w.id }) }, h('span', {}, h('strong', {}, w.name), h('span', { class: 'soft' }, w.about)), icon('right', 14))))));
  const naming = () => {
    const code = h('input', { type: 'text', maxlength: '24', placeholder: 'CS101', 'aria-label': 'Module code', autocomplete: 'off', spellcheck: 'false' });
    const name = h('input', { type: 'text', maxlength: '80', placeholder: 'Introduction to Programming', 'aria-label': 'Module name', autocomplete: 'off' });
    const problem = h('p', { class: 'key-problem', role: 'status', hidden: true });
    const why = { code: 'Use letters, numbers, spaces and hyphens for the code, up to 24 of them.', taken: 'You already have a module or folder with that code.' };
    const form = h('form', { class: 'add-form', onsubmit: async (e) => {
      e.preventDefault();
      const got = await window.noodle.modules.add({ code: code.value, name: name.value, used: progress.used() });
      problem.hidden = got.ok;
      if (!got.ok) { problem.textContent = why[got.why] || got.error || 'That didn’t work.'; code.focus(); return; }
      await reload();
      go({ view: 'setup', mod: got.id, way: state.way }, { replace: true });
    } },
    h('label', {}, h('span', {}, 'Code'), code), h('label', {}, h('span', {}, 'Name'), name), h('button', { type: 'submit', class: 'btn primary' }, 'Next'));
    main.replaceChildren(h('section', {}, h('h2', {}, 'What is it called?'), soft('If it has no code, make up a short name.'), form, problem));
    requestAnimationFrame(() => code.focus());
  };
  if (state.way) naming(); else choose();
  return { el: h('div', { class: 'screen settings setup' }, h('header', { class: 'topbar drag' }, iconButton('left', 'Back', back), h('strong', {}, 'Add a module')), main) };
}

const WHY = {
  signin: 'ChatGPT needs you to sign in again.', plan: 'This ChatGPT account can’t use its plan in other apps. It needs Plus or Pro.',
  allow: 'Noodle wasn’t allowed to use your plan. Sign in again and allow it.', limit: 'You’ve reached a limit on your ChatGPT plan. Everything so far is saved, so carry on once it resets.',
  busy: 'ChatGPT is busy. Everything so far is saved. Try again in a few minutes.', offline: 'You’re offline, or ChatGPT can’t be reached.', stopped: '',
  model: 'That model isn’t available to you. Choose another one.', lock: 'This Mac can’t encrypt your sign-in, so Noodle won’t keep it.', cut: 'The reply was cut off. Try again.',
  long: 'The reply was too long. Try again.', stuck: 'ChatGPT couldn’t get this part right after three tries. Try again, choose another model, or do this part with copy and paste.', other: 'Something went wrong. Everything so far is saved. Try again.',
};

const MAC_WHY = {
  ...WHY, busy: 'The model stopped answering. Everything so far is saved. Close other big apps and carry on.', memory: 'This Mac ran out of memory. Close other big apps and carry on. Everything so far is saved.',
  engine: 'The model couldn’t start. Restart Noodle and try again.', nomodel: 'The model isn’t here any more. Download it again.', cut: 'The model stopped in the middle. Everything so far is saved, so carry on.',
  stuck: 'Noodle couldn’t save this part. You can do it with one of the other ways, then carry on here.',
};

// Pages that were scanned but not added yet, by module, so looking at something else doesn't lose them.
const scannedFor = new Map();

// A module's files, what each is for, and the ways to have an AI set it up.
export function setupView({ mod, go, back, setup, saved, reload, state, tutor }) {
  const { noodle } = window;
  const { code } = mod;
  let now = null;
  let gone = false;

  // ---------- Files ----------
  const said = h('p', { class: 'soft', role: 'status', hidden: true });
  const say = (text) => { said.textContent = text; said.hidden = !text; };
  const arrivingSaid = h('span', { class: 'soft num', role: 'status' });
  const arrivingBar = bar(0);
  const arriving = reveal(false, h('div', { class: 'setup-progress arriving' }, h('div', {}, arrivingSaid), arrivingBar));
  const bring = async (paths) => {
    if (!paths.length) return;
    say('');
    drop.inert = getting.el.inert = true;
    try {
      const { added, same, skipped, bad, locked, rough = [] } = await setup.bring(code, paths);
      if (added.length) { found.clear(); getting.close(); }
      const other = skipped.filter((s) => /\.(pptx?|docx?|key|odp|odt|rtf)$/i.test(s));
      const unopened = [...bad, ...skipped.filter((s) => /\.zip$/i.test(s)).map((s) => s.split('/').at(-1))];
      say([added.length ? `Added ${plural(added.length, 'file')}.` : 'No new files were added.', same && `${plural(same, 'file')} ${same === 1 ? 'was' : 'were'} already here.`,
        unopened.length && `Couldn’t open ${unopened.join(', ')}.`,
        locked.length && `${locked.join(', ')} ${locked.length === 1 ? 'needs' : 'need'} a password. Open ${locked.length === 1 ? 'it' : 'them'} in Preview, export ${locked.length === 1 ? 'it' : 'each one'} as a PDF without one, and add that.`,
        other.length && `${plural(other.length, 'file')} ${other.length === 1 ? 'isn’t a PDF' : 'aren’t PDFs'}, so save ${other.length === 1 ? 'it' : 'them'} as PDF first: ${other.map((s) => s.split('/').at(-1)).slice(0, 6).join(', ')}${other.length > 6 ? ' and more' : ''}.`,
        rough.length && `Some pictures in ${rough.slice(0, 4).join(', ')}${rough.length > 4 ? ' and more' : ''} couldn’t be drawn. For the best copy, save ${rough.length === 1 ? 'it' : 'them'} as PDF in PowerPoint or Word, and add that.`].filter(Boolean).join(' '));
    } catch (e) { say(e.message); }
    drop.inert = getting.el.inert = false;
  };
  const drop = h('div', { class: 'drop' }, h('strong', {}, 'Drop your files here'), h('span', { class: 'soft' }, 'A folder, zips, PDFs, PowerPoint or Word files. Noodle copies them, so yours stay where they are.'),
    button('Choose files', async () => bring(await noodle.modules.choose())));
  const over = (on) => (e) => { e.preventDefault(); drop.classList.toggle('over', on); };
  drop.addEventListener('dragover', over(true));
  drop.addEventListener('dragleave', over(false));
  drop.addEventListener('drop', (e) => { over(false)(e); bring([...e.dataTransfer.files].map((f) => noodle.pathOf(f)).filter(Boolean)); });

  // ---------- Getting them ----------
  // What has turned up in Downloads since this screen opened. macOS asks before the first look, so it waits for a press.
  const since = Date.now();
  const found = (() => {
    const rows = h('ul', { class: 'setup-files' });
    const note = h('span', { class: 'soft', role: 'status' }, 'Noodle can show what you’ve just downloaded, so you don’t have to find it.');
    const off = new Set();
    let list = [];
    let timer = null;
    let at = since - 60000;
    const chosen = () => list.filter((f) => !off.has(f.path));
    const add = button('Add', () => bring(chosen().map((f) => f.path)), true);
    add.hidden = true;
    const look = button('Look in Downloads', () => { look.hidden = true; check(); });
    const draw = () => {
      const n = chosen().length;
      add.hidden = !list.length;
      add.disabled = !n;
      add.textContent = n === list.length && n > 1 ? `Add all ${n}` : `Add ${n}`;
      note.textContent = list.length ? 'New in Downloads' : 'Nothing new yet. Files show here as they arrive.';
      rows.replaceChildren(...list.map((f) => h('li', {}, tick(`Add ${f.name}`, !off.has(f.path), () => { if (off.has(f.path)) off.delete(f.path); else off.add(f.path); requestAnimationFrame(draw); return !off.has(f.path); }), h('span', { class: 'setup-name' }, h('span', {}, f.name)))));
    };
    const check = async () => {
      clearTimeout(timer);
      if (gone) return;
      try {
        const now_ = await setup.arrived(at);
        if (now_.map((f) => f.path).join() !== list.map((f) => f.path).join() || !timer) { list = now_; draw(); }
        timer = setTimeout(check, 3000);
      } catch { look.hidden = false; note.textContent = 'Noodle can’t see your Downloads folder. Allow it in System Settings, under Privacy & Security, Files and Folders, or drop the files below.'; }
    };
    return { el: h('div', { class: 'found' }, h('div', { class: 'key' }, note, look, add), rows), clear() { at = Date.now(); list = []; off.clear(); if (look.hidden) draw(); }, stop() { clearTimeout(timer); } };
  })();

  // Printed pages, from the iPhone's scanner or from photos. They stay here until they are added.
  const scanning = scanPane();
  const getting = (() => {
    const HAVE = h('div', {}, soft('Drop in everything for this module at once: notes, problem sheets, solutions, past papers and the textbook. Noodle works out which is which.'));

    // Themselves: the site, then its steps, then what arrived.
    const sites = ['Moodle', 'Canvas', 'Blackboard', 'Web page', 'OneDrive or Drive'];
    const titles = { 'Web page': 'A web page with links', 'OneDrive or Drive': 'Teams, OneDrive or Google Drive' };
    let site = saved.get('setupSite') || 'Moodle';
    const steps = h('div');
    const what = h('div', { class: 'download-guide' });
    let parts = null;
    const pick = sites.map((name) => h('button', { type: 'button', role: 'radio', onclick: () => { site = name; saved.set('setupSite', name); drawSite(); } }, name));
    const drawSite = () => { sites.forEach((s, i) => pick[i].setAttribute('aria-checked', String(s === site))); if (parts) steps.replaceChildren(parts.get(titles[site] || site)); };
    guideParts(setup).then((got) => { parts = got; drawSite(); what.append(...['What to get', 'Slides that aren’t PDFs', 'Fair use'].map((t) => fold(t, got.get(t)))); });
    const MYSELF = h('div', {}, h('ol', { class: 'setup-steps' },
      h('li', {}, h('span', {}, 'Where does your university put its files?'), h('div', { class: 'segments', role: 'radiogroup', 'aria-label': 'Your university’s site' }, pick)),
      h('li', {}, h('span', {}, 'Download everything for this module.'), h('div', { class: 'download-guide' }, steps)),
      h('li', {}, h('span', {}, 'Add what you downloaded.'))), what);

    // AI: the module's page, whose AI, one-time setup, the request, then what arrived.
    const address = h('input', { type: 'url', placeholder: 'https://', 'aria-label': 'Address of your module’s page', spellcheck: 'false', autocomplete: 'off' });
    address.addEventListener('input', () => { problem.hidden = true; });
    const problem = h('p', { class: 'key-problem', role: 'status', hidden: true }, 'Paste the address of your module’s page first. It starts with https://');
    const request = async (who) => {
      let ok = false;
      try { ok = new URL(address.value.trim()).protocol === 'https:'; } catch { /* Said below. */ }
      problem.hidden = ok;
      if (!ok) { address.focus(); return null; }
      return setup.fetching(mod, address.value.trim(), who);
    };
    const send = (who, then) => async () => { const text = await request(who); if (text) then(text); };
    const addNoodle = h('p', { class: 'key-problem', hidden: true }, 'Claude didn’t open. Install the Claude app from claude.ai/download, sign in, and press this again.');
    const link = (name, url) => h('button', { type: 'button', class: 'btn', onclick: () => window.open(url) }, name);
    const whose = [
      { id: 'claude', name: 'Claude', el: h('div', {}, soft('Needs the Claude app, Google Chrome and a paid Claude plan. When it’s done, Claude puts the files into Noodle for you.'), h('ol', { class: 'setup-steps' },
        h('li', {}, h('span', {}, 'Once only: add Claude to Chrome, and sign in to it there. Then turn it on in the Claude app, in Settings, under Connectors.'), link('Get Claude for Chrome', 'https://claude.com/chrome')),
        h('li', {}, h('span', {}, 'Once only: add Noodle to the Claude app. Press Install when Claude asks.'), button('Add Noodle to Claude', async () => { const got = await noodle.claude.install(); addNoodle.hidden = got.ok; }), addNoodle),
        h('li', {}, h('span', {}, 'In Chrome, sign in to your university’s site.')),
        h('li', {}, h('span', {}, 'Open a chat with the request filled in, turn on Claude in Chrome from its Connectors menu, and send it. Claude asks before it downloads.'), button('Open in Claude', send('claude', (t) => noodle.claude.open(t)), true), button('Copy the request', send('claude', (t) => copy(t, 'Copied')))))) },
      { id: 'chatgpt', name: 'ChatGPT', el: h('div', {}, soft('Needs the ChatGPT app for Mac and Google Chrome. How much it can do depends on your plan.'), h('ol', { class: 'setup-steps' },
        h('li', {}, h('span', {}, 'Once only: in the ChatGPT app, open Settings, then Computer Use, and install it for Chrome.'), link('Get the ChatGPT app', 'https://chatgpt.com/download/')),
        h('li', {}, h('span', {}, 'In Chrome, sign in to your university’s site.')),
        h('li', {}, h('span', {}, 'Start a new chat in the ChatGPT app, type @ and choose Chrome, then paste the request and send it. ChatGPT asks before it downloads.'), button('Copy the request', send('chatgpt', (t) => copy(t, 'Copied')), true)),
        h('li', {}, h('span', {}, 'When it’s done, add the files here.')))) },
    ];
    let who = saved.get('setupFetch') || 'claude';
    const whoFolds = whose.map((w) => reveal(w.id === who, w.el));
    const whoPick = whose.map((w) => h('button', { type: 'button', role: 'radio', onclick: () => { who = w.id; saved.set('setupFetch', who); drawWho(); } }, w.name));
    const drawWho = () => whose.forEach((w, i) => { whoPick[i].setAttribute('aria-checked', String(w.id === who)); whoFolds[i].show(w.id === who); });
    drawWho();
    const AI = h('div', {}, h('p', { class: 'warn' }, 'The AI uses your browser as you, signed in, and what’s on those pages goes to that company. Check your university allows it, and stay nearby while it works.'),
      h('label', { class: 'address' }, h('span', {}, 'Your module’s page'), address), problem,
      h('div', { class: 'segments', role: 'radiogroup', 'aria-label': 'Which AI' }, whoPick), whoFolds);

    const bodies = { have: HAVE, myself: MYSELF, ai: AI, scan: scanning.el };
    let at = state.way || null;
    const folds = GET.map((w) => reveal(w.id === at, h('div', { class: 'get-pane' }, bodies[w.id])));
    const arrivals = reveal(at === 'myself' || at === 'ai', found.el);
    const names = GET.map((w) => h('button', { type: 'button', role: 'radio', onclick: () => show(at === w.id ? null : w.id) }, w.short));
    const show = (next) => {
      at = next;
      state.way = next;
      GET.forEach((w, i) => { names[i].setAttribute('aria-checked', String(w.id === at)); folds[i].show(w.id === at); });
      arrivals.show(at === 'myself' || at === 'ai');
    };
    show(at);
    return { el: h('div', { class: 'getting' }, h('div', { class: 'segments', role: 'radiogroup', 'aria-label': 'How to get the files' }, names), folds, arrivals), close: () => show(null) };
  })();

  function scanPane() {
    let { pages = [], called = '' } = scannedFor.get(code) || {};
    const keepPages = () => { if (pages.length) scannedFor.set(code, { pages, called: name.value }); else scannedFor.delete(code); };
    let busy = null;
    let problem = '';
    const name = h('input', { type: 'text', maxlength: '80', placeholder: 'Textbook chapter 4', 'aria-label': 'What these pages are', autocomplete: 'off', value: called, oninput: () => keepPages() });
    const shots = h('ul', { class: 'scan-shots' });
    const told = h('p', { class: 'soft', role: 'status' });
    const WHY_SCAN = { nophone: 'No iPhone was found. It needs the same Apple Account as this Mac, with Bluetooth and Wi-Fi on, and to be nearby.', unreadable: 'That picture couldn’t be read.', noscan: 'This copy of Noodle can’t scan.', other: 'The scanner didn’t work. Try again.' };
    const choose = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: () => { photos([...choose.files]); choose.value = ''; } });
    const scan = button('Scan with iPhone', () => { if (busy) { noodle.scanStop(); busy = null; show(); } else phone(); }, true);
    const pick = button('Choose photos', () => choose.click());
    const add = button('Add to the module', async () => {
      add.disabled = true;
      try {
        await setup.scanned(code, name.value.trim() || 'Scanned pages', pages);
        pages = [];
        name.value = '';
        problem = '';
        say('Added your scan. Check below what it is.');
        getting.close();
      } catch (e) { problem = e.message; }
      show();
    }, true);
    const named = h('div', { class: 'key' }, name, add);
    const show = () => {
      keepPages();
      shots.replaceChildren(...pages.map((p, i) => h('li', {}, h('img', { src: `data:image/jpeg;base64,${p}`, alt: `Page ${i + 1}` }), h('span', { class: 'soft num' }, String(i + 1)),
        h('button', { type: 'button', 'aria-label': `Take out page ${i + 1}`, title: 'Take out', onclick: () => { pages = pages.filter((_, k) => k !== i); show(); } }, icon('close', 12)))));
      shots.hidden = !pages.length;
      named.hidden = !pages.length;
      add.disabled = !!busy || !pages.length;
      pick.disabled = !!busy;
      scan.textContent = busy ? 'Stop' : pages.length ? 'Scan more' : 'Scan with iPhone';
      told.textContent = busy === 'phone' ? 'Your iPhone’s scanner is opening. Scan each page, then press Save.' : busy ? 'Straightening your photos…' : problem || (pages.length ? `${plural(pages.length, 'page')}. Scan more, or say what ${pages.length === 1 ? 'it is' : 'they are'} and add ${pages.length === 1 ? 'it' : 'them'}.` : '');
      told.hidden = !told.textContent;
    };
    const hear = (event) => {
      if (busy !== 'phone' || gone) return;
      if (event.picture) pages = [...pages, event.picture];
      else if (event.end) { busy = null; problem = event.why && event.why !== 'cancelled' ? WHY_SCAN[event.why] || WHY_SCAN.other : ''; }
      show();
    };
    async function phone() {
      busy = 'phone';
      problem = '';
      show();
      const started = await noodle.scanPhone().catch(() => ({ ok: false, why: 'other' }));
      if (!started.ok) { busy = null; problem = WHY_SCAN[started.why] || WHY_SCAN.other; show(); }
    }
    async function photos(files) {
      if (!files.length || busy) return;
      busy = 'photos';
      problem = '';
      show();
      for (const file of files) {
        const got = await file.arrayBuffer().then((bytes) => noodle.scanPhoto(new Uint8Array(bytes))).catch(() => ({ ok: false, why: 'unreadable' }));
        if (got.ok) pages = [...pages, got.picture]; else problem = WHY_SCAN[got.why] || WHY_SCAN.other;
      }
      busy = null;
      if (!gone) show();
    }
    const el = h('div', {}, soft('For printed pages: a chapter of a textbook, a handout, a past paper. Noodle reads them and keeps the pages too, so you always see the real thing. Lay the book flat, in good light, and scan a page or an opening at a time.'),
      h('div', { class: 'key scan-start' }, scan, pick, choose), told, shots, named);
    el.addEventListener('dragover', (e) => e.preventDefault());
    el.addEventListener('drop', (e) => { const list = photosIn(e.dataTransfer); if (list.length) { e.preventDefault(); photos(list); } });
    show();
    return { el, hear, stop() { if (busy === 'phone') noodle.scanStop(); } };
  }

  const fileList = h('ul', { class: 'setup-files' });
  const rows = new Map();
  const select = (label, options, value, pick, disabled) => {
    const el = h('select', { 'aria-label': label, disabled }, options.map((o) => h('option', { value: o.id, selected: o.id === value }, o.name)));
    el.addEventListener('change', () => pick(el.value));
    return el;
  };
  // How reading a scanned file is going, or that it is one.
  const reading = (file, f) => {
    const run = setup.reader.state[file];
    if (run) return `, reading the scan: ${run.done} of ${run.total}`;
    return f.scans >= f.pages * MOSTLY && f.scans > 0 ? ', scanned' : '';
  };
  const drawFiles = () => {
    const files = Object.entries(now.setup.files);
    const sheets = files.filter(([, f]) => ['sheet', 'paper'].includes(f.kind)).map(([file]) => file);
    const order = KINDS.map((k) => k.id);
    files.sort(([a, x], [b, y]) => order.indexOf(x.kind) - order.indexOf(y.kind) || titleOf(a).localeCompare(titleOf(b), 'en', { numeric: true }));
    // A row is only made again when what can be chosen on it changes. The rest of the time a menu that is open stays open.
    const shown = files.map(([file, f]) => {
      const name = titleOf(file);
      const started = (f.read || 0) > 0;
      const facts = [plural(f.pages, 'page'), reading(file, f), now.progress.files[file] && ', set up'].filter(Boolean).join('');
      const made = JSON.stringify([f.kind, !!f.due, started, f.kind === 'solutions' && [sheets, pairOf(now.setup, file)]]);
      const old = rows.get(file);
      if (old?.made === made) { old.facts.textContent = facts; return old.el; }
      const said = h('span', { class: 'soft num' }, facts);
      const due = ['sheet', 'paper'].includes(f.kind) && h('label', { class: 'due', title: 'Noodle won’t have answers written for it' },
        tick(`${name} still counts towards my mark`, !!f.due, () => { setup.setFile(code, file, { due: !f.due }); return !f.due; }), h('span', { class: 'soft' }, 'To hand in'));
      const el = h('li', {}, h('span', { class: 'setup-name' }, h('span', {}, name), said),
        due,
        f.kind === 'solutions' && select(`${name} are the solutions to`, [{ id: '', name: 'Choose its sheet' }, ...sheets.map((s) => ({ id: s, name: `For ${titleOf(s)}` }))], pairOf(now.setup, file) || '', (of) => setup.setFile(code, file, { of }), started),
        select(`What ${name} is`, KINDS, f.kind, (kind) => setup.setFile(code, file, { kind }), started));
      rows.set(file, { made, facts: said, el });
      return el;
    });
    if (shown.length !== fileList.children.length || shown.some((el, i) => el !== fileList.children[i])) fileList.replaceChildren(...shown);
    fileList.hidden = !files.length;
    filesNote.hidden = !files.length;
  };
  const filesNote = soft('Check what each file is. Tick “To hand in” for work that still counts towards your mark, and no answers are written for it.');

  // ---------- Setting it up ----------
  const percent = h('strong', { class: 'num' });
  const progressBar = bar(0);
  const status = h('span', { class: 'soft' });
  const timeLeft = h('span', { class: 'soft num', role: 'status', hidden: true });
  const canRun = !!tutor.mac();
  const panes = { ...(canRun && { mac: macPane() }), claude: claudePane(), chatgpt: chatgptPane(), paste: pastePane() };
  const ways = [...(canRun ? [{ id: 'mac', name: 'This Mac' }] : []), { id: 'claude', name: 'Claude' }, { id: 'chatgpt', name: 'ChatGPT' }, { id: 'paste', name: 'Copy and paste' }];
  let way = saved.get('setupWay') || 'claude';
  if (!panes[way]) way = 'claude';
  const segments = ways.map((w) => h('button', { type: 'button', role: 'radio', onclick: () => { way = w.id; saved.set('setupWay', way); drawWay(); } }, w.name));
  const folds = ways.map((w) => reveal(false, h('div', { class: 'who-pane' }, panes[w.id].el)));
  folds.forEach((f) => f.classList.add('who-fold'));
  const drawWay = () => {
    ways.forEach((w, i) => { segments[i].setAttribute('aria-checked', String(w.id === way)); folds[i].show(w.id === way); });
    warning.show(way !== 'mac');
    instructions.show(way !== 'mac');
    panes[way].draw();
  };
  const warning = reveal(true, h('p', { class: 'warn' }, 'This sends your course files to that company. Check your university allows it first. It uses the account you already have, not an API key.'));
  const instructions = reveal(true, fold('Read the instructions the AI gets', guideText()));
  const work = h('section', {}, h('h2', {}, 'Set up with AI'),
    soft('Splits your lectures into topics, files every question under one, and writes answers and quizzes. AI makes mistakes, so check anything that looks wrong.'),
    h('div', { class: 'setup-progress' }, h('div', {}, percent, status), progressBar, timeLeft),
    h('div', { class: 'segments', role: 'radiogroup', 'aria-label': 'How to set it up' }, segments), warning, folds, instructions);
  const ready = h('section', { class: 'setup-done' }, h('h2', {}, 'It’s all set up'), soft('Add new files here as they come out, and only those get set up.'), button(`Open ${code}`, () => go({ view: 'module', mod: mod.id }), true));
  const checking = checksRow(setup, mod, { hasModel: tutor.hasModel });
  ready.append(checking);

  function guideText() {
    const box = h('pre', { class: 'guide-text' });
    setup.guide().then((text) => { box.textContent = text.replace(/<!--.*?-->\n?/g, ''); });
    return box;
  }

  function macPane() {
    const row = (part, idle) => { const el = partRow(tutor, part, { idle }); return { part, el, box: reveal(false, h('div', { class: 'part' }, h('h3', {}, { model: 'The model', match: 'Matching questions', pages: 'Reading scanned pages' }[part]), el)) }; };
    const scans = () => Object.values(now?.setup.files || {}).some((f) => f.scans >= f.pages * MOSTLY && f.scans > 0);
    const rows = [row('model', (p, free) => `${gb(p.size)}${free ? `, and you have ${gb(free)} free` : ''}.`), row('match', (p) => `${gb(p.size)}. It helps find the subtopic each question belongs to.`), row('pages', (p) => `${gb(p.size)}. It reads the formulas on the pages you scanned.`)];
    const needed = () => rows.filter((r) => r.part !== 'pages' || scans());
    const box = h('div');
    const draw = () => {
      const mac = tutor.mac();
      for (const r of rows) { r.box.show(!mac[r.part]?.ready && needed().includes(r)); if (mac[r.part]) r.el.draw(); }
      const here = needed().every((r) => mac[r.part]?.ready);
      const run = setup.onMac.state;
      const mine = run.code === code;
      const why = mine && !run.busy && run.why;
      // Checks going on for another module make way for this.
      const going = run.busy && !run.checking;
      const other = setup.runner.state.busy;
      box.replaceChildren(
        h('div', { class: 'key' }, h('span', { class: 'soft num', role: 'status' }, going && mine ? run.note || run.title || 'Starting' : going ? `Working on ${run.code}` : other ? 'ChatGPT is still working.' : 'You can use Noodle for other things while it works.'),
          going ? button('Stop', () => setup.onMac.stop()) : h('button', { type: 'button', class: 'btn primary', disabled: !here || other, onclick: () => setup.onMac.start(code) }, now?.progress.percent ? 'Carry on' : 'Start')),
        h('p', { class: 'key-problem', hidden: !why }, MAC_WHY[why] ?? MAC_WHY.other, why === 'stuck' && h('span', { class: 'soft' }, ` ${run.problems[0]}`)));
    };
    return { draw, el: h('div', {},
      soft('Free, and nothing leaves this Mac. A whole module can take hours, so plug it in and leave the lid open. Each part is ready to use as soon as it’s done, and it carries on if you close Noodle and come back.'),
      soft('It’s a small model, so it makes more mistakes than Claude or ChatGPT. Once the module is ready, it checks its quizzes and answers in the background and puts right what it finds. It asks you about any question it can’t place.'), rows.map((r) => r.box), box) };
  }

  function claudePane() {
    const start = `Set up my ${code} module in Noodle. Keep going until it’s finished.`;
    const live = soft();
    const problem = h('p', { class: 'key-problem', hidden: true });
    const install = button('Add Noodle to Claude', async () => {
      const got = await noodle.claude.install();
      problem.hidden = got.ok;
      if (!got.ok) { problem.textContent = 'Claude didn’t open. Install the Claude app from claude.ai/download, sign in, and press this again.'; return; }
      draw();
    }, true);
    const off = button('Turn off', async () => { await noodle.claude.turn(false); draw(); });
    const on = button('Turn on', async () => { await noodle.claude.turn(true); draw(); });
    const draw = async () => {
      const s = await noodle.claude.status();
      if (gone) return;
      off.hidden = !s.on;
      on.hidden = s.on;
      const { claude } = setup;
      live.textContent = claude.code === code && claude.title ? `Claude is on: ${claude.title}` : s.on ? 'Noodle is ready for Claude. Keep it open while Claude works.' : 'Noodle isn’t listening to Claude yet.';
    };
    return { draw, el: h('div', {},
      soft('Claude works through your module by itself and saves each part here. It needs the Claude app for Mac, and uses your Claude plan’s normal limits.'),
      h('ol', { class: 'setup-steps' },
        h('li', {}, h('span', {}, 'Once only: add Noodle to the Claude app. Press Install when Claude asks.'), install),
        h('li', {}, h('span', {}, 'Open a chat with the request filled in, and send it. Let Claude use Noodle’s tools when it asks.'), button('Open in Claude', () => noodle.claude.open(start)), button('Copy the request', () => copy(start, 'Copied')))),
      problem, h('div', { class: 'key' }, live, off, on),
      soft('If you reach a limit, everything so far is saved. Say “carry on setting up” once it resets.')) };
  }

  function chatgptPane() {
    let account = null;
    let models = null;
    let why = '';
    let waiting = false;
    const box = h('div');
    const load = async () => {
      account = await noodle.chatgpt.status();
      if (account.on && !models) { const got = await noodle.chatgpt.models(); if (got.ok) models = got.models; else { why = got.why; account = await noodle.chatgpt.status(); } }
      if (!gone) show();
    };
    const signIn = async () => {
      waiting = true; why = ''; show();
      const got = await noodle.chatgpt.in();
      waiting = false; why = got.ok ? '' : got.why; models = null;
      await load();
    };
    const show = () => {
      const run = setup.runner.state;
      const mine = run.code === code;
      const said_ = why || (mine && !run.busy && run.why) || '';
      const text = WHY[said_] ?? WHY.other;
      const note = h('p', { class: 'key-problem', hidden: !said_ || !text }, text, said_ === 'stuck' && run.problems && h('span', { class: 'soft' }, ` ${run.problems[0]}`));
      if (!account?.on) {
        box.replaceChildren(h('div', { class: 'key' }, h('button', { type: 'button', class: 'btn primary', disabled: waiting || !account, onclick: signIn }, 'Continue with ChatGPT'),
          waiting && h('span', { class: 'soft' }, 'Finish signing in in your browser'), waiting && button('Cancel', () => noodle.chatgpt.cancel())), note);
        return;
      }
      const pick = select('Model', models || [], saved.get('chatgptModel'), (id) => saved.set('chatgptModel', id), run.busy);
      box.replaceChildren(
        h('div', { class: 'key' }, h('span', { class: 'soft' }, `Signed in${account.email ? ` as ${account.email}` : ''}`), button('Sign out', async () => { setup.stopChatgpt(); await noodle.chatgpt.out(); models = null; why = ''; load(); })),
        models && h('div', { class: 'key' }, h('span', {}, 'Model'), pick),
        h('div', { class: 'key' }, h('span', { class: 'soft', role: 'status' }, run.busy && mine ? [run.title, run.note].filter(Boolean).join('. ') || 'Starting' : run.busy ? `Working on ${run.code}` : 'Keep Noodle open while it works.'),
          run.busy ? button('Stop', () => setup.stopChatgpt()) : h('button', { type: 'button', class: 'btn primary', disabled: !models, onclick: () => { why = ''; setup.chatgpt(code, pick.value); } }, now?.progress.percent ? 'Carry on' : 'Start')), note);
    };
    return { draw: () => { if (account) show(); else { show(); load(); } }, el: h('div', {},
      soft('Works through your module by itself, here in Noodle. It uses the plan you already pay for, and needs ChatGPT Plus or Pro. You can see and limit what Noodle uses in ChatGPT’s settings.'), box) };
  }

  function pastePane() {
    let step = null;
    let asked = 0;
    const title = h('strong');
    const reply = h('textarea', { rows: '5', placeholder: 'Paste the whole reply here', 'aria-label': 'The AI’s reply', spellcheck: 'false' });
    const list = h('ul', { class: 'problems' });
    const problem = h('div', { class: 'paste-problem', hidden: true }, h('p', { class: 'key-problem' }), list);
    let problems = [];
    const show = button('Show the PDF', () => noodle.modules.show(step.files[0]));
    const box = h('div', {}, h('p', {}, title),
      h('ol', { class: 'setup-steps' },
        h('li', {}, h('span', {}, 'Copy this part’s prompt and paste it into a chat with any AI.'), button('Copy the prompt', () => copy(step.prompt, 'Prompt copied'), true)),
        h('li', {}, h('span', {}, 'If there are formulas or figures, attach the PDF as well. It makes a big difference.'), show),
        h('li', {}, h('span', {}, 'Copy the whole reply, paste it here and check it.'))),
      reply, h('div', { class: 'key' }, h('span', { class: 'soft' }, 'One chat can do several parts. Start a new one if it gets slow or forgetful.'), button('Check and save', async () => {
        const got = await setup.engine.save(code, reply.value, SIZES.paste).catch((e) => ({ ok: false, problems: [e.message] }));
        problem.hidden = got.ok;
        if (got.ok) { reply.value = ''; toast('Saved'); draw(true); return; }
        problems = got.problems;
        problem.firstChild.textContent = `${plural(problems.length, 'thing')} to fix before Noodle can use this. Send them back to the same chat, then paste its new reply.`;
        list.replaceChildren(...problems.slice(0, 6).map((p) => h('li', {}, p)), ...(problems.length > 6 ? [h('li', {}, `and ${problems.length - 6} more`)] : []));
      }, true)), problem);
    problem.append(button('Copy what to fix', () => copy(fixPrompt(problems, step.code), 'Copied')));
    const draw = async (fresh = false) => {
      const mine = ++asked;
      if (fresh || !step) title.textContent = 'Getting the next part ready…';
      const got = await setup.engine.next(code, SIZES.paste).catch((e) => ({ error: e.message }));
      if (gone || mine !== asked) return;
      if (got.error || got.done) { title.textContent = got.error || 'Nothing left to do.'; return; }
      step = got;
      title.textContent = step.title;
      show.parentElement.hidden = !step.files.length;
    };
    return { draw, el: box };
  }

  // ---------- Things to check, and the end ----------
  const checks = h('ul', { class: 'problems' });
  const checkSection = h('section', {}, h('h2', {}, 'Worth checking'), soft('The AI wasn’t sure about these. Compare them with the page.'), checks, button('Clear the list', () => setup.clearChecks(code)));

  // The questions that could go in more than one place. One at a time, because each takes some thought.
  const asking = h('div', { class: 'placing' });
  const askSection = h('section', {}, h('h2', {}, 'Where do these go?'), asking);
  let asked = '';
  async function drawPlacing() {
    const subs = now.mod.topics.flatMap((t) => t.subtopics.map((s) => ({ ...s, topic: t })));
    const left = (now.setup.unsure || []).map((u) => ({ ...u, at: subs.find((s) => s.questions.some((q) => q.id === u.id)) })).filter((u) => u.at);
    askSection.hidden = !left.length;
    const [first] = left;
    const key = first ? `${first.id} ${left.length}` : '';
    if (key === asked) return;
    asked = key;
    if (!first) { asking.replaceChildren(); return; }
    const q = first.at.questions.find((x) => x.id === first.id);
    const words = h('div', { class: 'written placing-words' });
    words.innerHTML = toHtml(await setup.wordsOf(code, q.id));
    if (gone || key !== asked) return;
    const put = (to) => { asking.inert = true; setup.choose(code, q.id, to).finally(() => { asking.inert = false; }); };
    const offered = first.choices.map((id) => subs.find((s) => s.id === id)).filter(Boolean);
    const rest = subs.filter((s) => !s.topic.basic && !offered.includes(s));
    asking.replaceChildren(
      soft(left.length === 1 ? 'Noodle wasn’t sure about one question. Choose the best fit.' : `Noodle wasn’t sure about ${left.length} questions. Choose the best fit for each.`),
      h('strong', {}, q.source), words,
      h('div', { class: 'placing-choices' }, offered.map((s) => h('button', { type: 'button', onclick: () => put(s.id) }, h('span', {}, s.name), h('span', { class: 'soft' }, s.topic.name)))),
      rest.length > 0 && select('Somewhere else', [{ id: '', name: 'Somewhere else…' }, ...rest.map((s) => ({ id: s.id, name: `${s.topic.name}: ${s.name}` }))], '', (to) => to && put(to)));
  }
  let sure = false;
  const remove = button('Remove this module', async () => {
    if (!sure) { sure = true; remove.textContent = `Move ${code} to the Bin?`; keep.hidden = false; keep.focus(); return; }
    setup.stopChatgpt();
    const got = await setup.onMac.without(code, () => noodle.modules.remove(code));
    if (!got.ok) { toast(got.error || 'It couldn’t be removed'); return; }
    await reload();
    go({ view: 'menu' });
  });
  const keep = h('button', { type: 'button', class: 'btn', hidden: true, onclick: () => { sure = false; remove.textContent = 'Remove this module'; keep.hidden = true; } }, 'Keep it');

  // Copying files in, looking through them, and reading the scanned ones.
  function drawAdding() {
    const now_ = setup.adding();
    const mine = now_?.code === code;
    arriving.show(mine);
    if (!mine) return;
    const { what, file, done, total, time } = now_;
    arrivingBar.set(total ? (100 * done) / total : 0);
    arrivingSaid.textContent = { copy: total ? `Adding file ${done + 1} of ${total}` : 'Opening your files', look: `Looking through file ${done + 1} of ${total}`, read: `Reading the scanned pages in ${file && titleOf(file)}: ${done} of ${total}` }[what]
      + (time === null ? what === 'read' ? '. The first page can take half a minute.' : '…' : `. ${sayLeft(time)}.`);
  }

  let looked = false;
  async function draw() {
    const got = await setup.state(code).catch(() => null);
    if (gone || !got) return;
    now = got;
    const any = Object.keys(now.setup.files).length > 0;
    checking.now(now.mod);
    if (!looked) { looked = true; setup.findScans(code, now.setup).catch(() => {}); }
    drawFiles();
    // The model on this Mac is followed closely. The others only say when a whole part is done.
    const mac = setup.onMac.state;
    const onMac = mac.code === code && mac.percent > 0 && !now.progress.done;
    const along = onMac ? mac.percent : now.progress.percent;
    percent.textContent = `${along}%`;
    progressBar.set(along);
    const going = (mac.busy && !mac.checking && mac.code === code) || (setup.runner.state.busy && setup.runner.state.code === code);
    const time = onMac ? mac.time : setup.pacing(code, along);
    timeLeft.hidden = !going && !(time && setup.claude.code === code);
    timeLeft.textContent = `${sayLeft(time)}.${onMac && mac.later > 60 ? ` Checking it afterwards takes ${sayLeft(mac.later).replace(/ left$/, '').replace(/^./, (c) => c.toLowerCase())}, and you can use the module meanwhile.` : ''}`;
    const topics = now.mod.topics.filter((t) => !t.basic);
    const subs = topics.flatMap((t) => t.subtopics);
    status.textContent = subs.length ? `${plural(subs.length, 'subtopic')}, ${plural(subs.reduce((n, s) => n + s.questions.length, 0), 'question')}` : going ? '' : 'Not started';
    work.hidden = !any || now.progress.done;
    ready.hidden = !any || !now.progress.done;
    checks.replaceChildren(...(now.setup.checks || []).map((c) => h('li', {}, h('span', { class: 'soft' }, `${c.where}: `), c.text)));
    checkSection.hidden = !now.setup.checks?.length;
    drawPlacing();
    if (!work.hidden) drawWay();
  }

  const el = h('div', { class: 'screen settings setup' },
    h('header', { class: 'topbar drag' }, iconButton('left', 'Back', back), h('strong', {}, code), h('span', { class: 'soft' }, mod.name), h('span', { class: 'fill' }), button('Open the module', () => go({ view: 'module', mod: mod.id }))),
    h('main', { class: 'settings-main' }, ready, askSection, checkSection,
      h('section', {}, h('h2', {}, 'Files'), arriving, getting.el, drop, said, filesNote, fileList), work,
      h('section', {}, h('h2', {}, 'Remove'), soft('Its folder goes to the Bin, and your ticks are kept in case you put it back.'), h('div', { class: 'key' }, h('span', {}, remove, ' ', keep)))));
  // The first draw needs the files read, so these wait out of sight.
  for (const s of [work, ready, askSection, checkSection]) s.hidden = true;
  setup.hearScans(scanning.hear);
  drawAdding();
  let timer = null;
  const stop = setup.watch(() => { drawAdding(); clearTimeout(timer); timer = setTimeout(draw, 60); });
  const stopModel = tutor.watch(() => { if (way === 'mac' && !work.hidden) panes.mac.draw(); });
  draw();
  return { el, destroy() { gone = true; found.stop(); scanning.stop(); setup.hearScans(null); clearTimeout(timer); stop(); stopModel(); } };
}
