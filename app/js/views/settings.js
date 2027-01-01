import { h, iconButton } from '../dom.js';
import { reveal } from '../widgets.js';
import { slider, spread } from '../motion.js';
import { noodle } from '../noodle.js';
import { play } from '../sound.js';
import { ACCENTS, ASSISTANTS, SHELVES, THEMES, gb } from '../settings.js';
import { countdown, longDate, validDate } from '../dates.js';
import { partRow } from './ask.js';

// A row of buttons where one is on. A bar slides behind the one chosen.
const choice = (name, options, current, pick) => {
  const buttons = options.map((o) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(o.id === current), onclick: () => {
    buttons.forEach((b, i) => b.setAttribute('aria-checked', String(options[i] === o)));
    place();
    pick(o.id);
  } }, h('span', {}, o.name)));
  const row = h('div', { class: 'segments', role: 'radiogroup', 'aria-label': name }, buttons);
  const place = slider(row);
  return row;
};

const toggle = (name, on, change) => h('button', { type: 'button', class: 'switch', role: 'switch', 'aria-checked': String(on), 'aria-label': name, onclick: (e) => {
  const now = e.currentTarget.getAttribute('aria-checked') !== 'true';
  e.currentTarget.setAttribute('aria-checked', String(now));
  change(now);
} }, h('i'));

// A setting: what it is on the left, and its control on the right.
const line = (name, about, control) => h('div', { class: 'line' }, h('div', { class: 'line-text' }, h('span', {}, name), about && h('span', { class: 'soft' }, about)), control);

// Each theme is a small picture of the app in its own colours.
function themeGrid(settings) {
  const cards = THEMES.map((t) => h('button', { type: 'button', class: 'theme', role: 'radio', 'data-theme': t.id, onclick: (e) => { const card = e.currentTarget; spread(card, () => { settings.set('theme', t.id); draw(); }); } },
    h('span', { class: 'theme-art', 'aria-hidden': 'true' }, h('i'), noodle({ key: `theme/${t.id}`, percent: 62, width: 150, height: 46, strand: 3.4, gap: 1.6, turn: 11, shape: { loops: [1, 0.7], at: 0.55 } })),
    h('span', { class: 'theme-name' }, t.name)));
  const group = (name, light) => h('div', { class: 'theme-group' }, h('h3', { class: 'soft' }, name), h('div', { class: 'themes', role: 'radiogroup', 'aria-label': `${name} themes` }, cards.filter((_, i) => !!THEMES[i].light === light)));
  const draw = () => cards.forEach((c, i) => {
    const { id } = THEMES[i];
    const on = id === settings.get('theme') || (settings.get('follow') && id === settings.get('other'));
    c.setAttribute('aria-checked', String(on));
  });
  draw();
  return { el: h('div', {}, group('Dark', false), group('Light', true)), draw };
}

function accentRow(settings) {
  const dots = ACCENTS.map((a) => h('button', { type: 'button', role: 'radio', class: 'dot', title: a.name, 'aria-label': a.name, style: a.dark && { '--dot-dark': a.dark, '--dot-light': a.light }, onclick: () => { settings.set('accent', a.id); draw(); } }));
  const draw = () => dots.forEach((d, i) => d.setAttribute('aria-checked', String(ACCENTS[i].id === settings.get('accent'))));
  draw();
  return h('div', { class: 'dots', role: 'radiogroup', 'aria-label': 'Accent colour' }, dots);
}

const KEYS = [
  ['Settings', '⌘ ,'], ['Main menu', '⇧ ⌘ M'], ['Back', '⌘ ['], ['Next subtopic', '⌥ ⌘ →'], ['Previous subtopic', '⌥ ⌘ ←'],
  ['One side or two', '⌘ \\'], ['Close tab', '⌘ W'], ['Bigger pages', '⌘ +'], ['Smaller pages', '⌘ −'], ['Fit pages', '⌘ 0'], ['Page colours', '⇧ ⌘ P'],
];

const COMPANIES = {
  gemini: { maker: 'Google', from: 'Google AI Studio', keys: 'https://aistudio.google.com/apikey' },
  openai: { maker: 'OpenAI', from: 'the OpenAI platform site', keys: 'https://platform.openai.com/api-keys', plan: 'ChatGPT Plus' },
  claude: { maker: 'Anthropic', from: 'the Claude Console', keys: 'https://platform.claude.com/settings/keys', plan: 'Claude Pro' },
};

// A company's key. It is checked with them, then never shown again.
function companyPane(tutor, who) {
  const { maker, from, keys, plan } = COMPANIES[who];
  const input = h('input', { type: 'password', placeholder: 'Paste your key here', 'aria-label': `${tutor.name(who)} API key`, autocomplete: 'off', spellcheck: 'false' });
  const save = h('button', { type: 'submit', class: 'btn' }, 'Save');
  const form = h('form', { class: 'key', onsubmit: async (e) => {
    e.preventDefault();
    if (!input.value.trim()) { input.focus(); return; }
    save.disabled = true;
    save.textContent = 'Checking…';
    const result = await tutor.setKey(who, input.value);
    save.disabled = false;
    save.textContent = 'Save';
    if (result.ok) input.value = '';
    draw(result.ok ? '' : result.why === 'key' ? `${maker} didn’t accept that key. Copy it again and paste the whole thing.` : tutor.problem(result.why, who));
  } }, input, save);
  const remove = h('button', { type: 'button', class: 'btn', onclick: async () => { await tutor.setKey(who, ''); draw(); input.focus(); } }, 'Remove');
  const saved = h('div', { class: 'key' }, h('span', { class: 'soft' }, 'Your key is saved on this Mac, encrypted.'), remove);
  const problem = h('p', { class: 'key-problem', role: 'status' });
  const draw = (text = '') => {
    form.hidden = tutor.hasKey(who);
    saved.hidden = !tutor.hasKey(who);
    problem.textContent = text;
    problem.hidden = !text;
  };
  draw();
  const el = h('div', {},
    h('p', { class: 'soft' }, `What you ask is sent to ${maker} with the question or page it’s about. It can be wrong.`, plan && ` ${plan} doesn’t cover this, so the key needs its own credit.`),
    form, saved, problem,
    h('a', { class: 'key-link', href: keys, target: '_blank', rel: 'noreferrer' }, `Get a key from ${from}`));
  return { el, focus: () => { if (!tutor.hasKey(who)) input.focus({ preventScroll: true }); } };
}

// The free model: whether it is here, and the two parts of it.
function macPane(tutor) {
  const intro = [
    h('p', { class: 'soft' }, 'Free, and it works offline once downloaded. Nothing you write leaves this Mac.'),
    h('p', { class: 'soft' }, 'It can be wrong, and is weaker than the others at explaining why.'),
  ];
  if (!tutor.mac()) return { el: h('div', {}, intro, h('p', {}, 'This copy of Noodle has no model in it.')), draw() {} };
  // Removing asks once, where the button was.
  let sure = false;
  const ask = h('button', { type: 'button', class: 'btn', onclick: () => { sure = true; draw(); keep.focus(); } }, 'Remove');
  const yes = h('button', { type: 'button', class: 'btn', onclick: async () => { sure = false; yes.disabled = true; await tutor.removeModel(); yes.disabled = false; } }, 'Remove it');
  const keep = h('button', { type: 'button', class: 'btn', onclick: () => { sure = false; draw(); ask.focus(); } }, 'Keep it');
  const model = partRow(tutor, 'model', {
    idle: (part, free) => `${gb(part.size)}${free ? `, and you have ${gb(free)} free` : ''}.`,
    extra: [ask, yes, keep],
  });
  const pages = partRow(tutor, 'pages', { idle: (part) => `${gb(part.size)}. It lets the model see pages, formulas and all.` });
  const pagesRow = reveal(false, h('div', { class: 'part' }, h('h3', {}, 'Reading page pictures'), pages));
  function draw() {
    const mac = tutor.mac();
    const kept = mac.model.got + mac.pages.got + (mac.match?.got || 0);
    const working = !!(mac.model.busy || mac.pages.busy || mac.match?.busy);
    model.draw();
    if (working || !kept) sure = false;
    ask.hidden = sure || working || !kept;
    yes.hidden = keep.hidden = !sure;
    const said = model.querySelector('.get-said');
    const act = model.querySelector('.get-act');
    if (sure) {
      said.textContent = `Remove the model? You’ll get back ${gb(kept)}.`;
      act.hidden = true;
    }
    const show = mac.model.ready || !!mac.model.busy || mac.pages.ready || !!mac.pages.busy;
    if (show) pages.draw();
    pagesRow.show(show);
  }
  draw();
  return { el: h('div', {}, intro, h('div', { class: 'part' }, h('h3', {}, 'The model'), model), pagesRow), draw };
}

// Who answers in the study assistant. Only what belongs to the one chosen is shown.
function assistantSection(tutor, focus) {
  const panes = { mac: macPane(tutor), gemini: companyPane(tutor, 'gemini'), openai: companyPane(tutor, 'openai'), claude: companyPane(tutor, 'claude') };
  const folds = Object.entries(panes).map(([who, pane]) => {
    const fold = reveal(who === tutor.who(), h('div', { class: 'who-pane' }, pane.el));
    fold.classList.add('who-fold');
    fold.dataset.who = who;
    return fold;
  });
  const draw = () => {
    for (const fold of folds) fold.show(fold.dataset.who === tutor.who());
    panes.mac.draw();
  };
  const el = h('section', { class: 'assistant' }, h('h2', {}, 'Study assistant'),
    h('p', { class: 'soft' }, 'Checks your working, gives hints and explains pages. Choose who answers.'),
    choice('Who answers', ASSISTANTS, tutor.who(), (id) => tutor.setWho(id)), folds);
  if (focus) requestAnimationFrame(() => panes[tutor.who()].focus?.());
  return { el, destroy: tutor.watch(draw) };
}

export function settingsView({ modules, progress, settings, tutor, back, go, folder, update: fetchNew, state }) {
  const exams = modules.map((mod) => {
    const note = h('span', { class: 'exam-note' });
    const input = h('input', { type: 'date', 'aria-label': `Exam date for ${mod.code}` });
    const clear = h('button', { type: 'button', class: 'btn', onclick: () => { progress.setExam(mod, null); draw(); } }, 'Clear');
    const draw = () => {
      const exam = progress.exam(mod);
      input.value = exam.date;
      clear.hidden = exam.placeholder;
      note.className = exam.placeholder ? 'exam-note placeholder' : 'exam-note soft';
      note.textContent = exam.placeholder ? `Placeholder, set the real date (${countdown(exam.date)})` : `${longDate(exam.date)}, ${countdown(exam.date).toLowerCase()}`;
    };
    input.addEventListener('change', () => { if (validDate(input.value)) progress.setExam(mod, input.value); draw(); });
    draw();
    if (state.focus === mod.id) requestAnimationFrame(() => input.focus());
    return h('div', { class: 'exam' }, h('strong', {}, mod.code), input, note, clear);
  });

  const update = h('button', { type: 'button', class: 'btn' }, 'Check for new files');
  update.addEventListener('click', async () => {
    update.disabled = true;
    update.textContent = 'Checking…';
    const result = await fetchNew();
    update.disabled = false;
    update.textContent = result.ok ? 'Up to date' : 'Try again';
    if (!result.ok) where.textContent = result.error;
  });
  const where = h('p', { class: 'soft' }, 'Your modules folder is a git copy, so Noodle can fetch what’s new in it.');

  const assistant = assistantSection(tutor, state.focus === 'key');
  const grid = themeGrid(settings);
  const set = (key) => (value) => settings.set(key, value);
  const pick = (name, key, options) => choice(name, options, settings.get(key), set(key));
  const section = (name, ...body) => h('section', {}, h('h2', {}, name), body);
  const hide = (name) => (on) => settings.set('hidden', on ? settings.get('hidden').filter((x) => x !== name) : [...settings.get('hidden'), name]);

  // One part at a time, so none of it is a long page to scroll through.
  const PARTS = {
    look: ['Look', () => [
      section('Colour theme', line('Follow the Mac', 'Use one light theme and one dark one, and change with your Mac.', toggle('Follow the Mac', settings.get('follow'), (on) => { settings.set('follow', on); grid.draw(); })), grid.el),
      section('Details', line('Accent', 'For buttons and progress.', accentRow(settings)),
        line('Lettering', null, pick('Lettering', 'letters', [{ id: 'plain', name: 'Plain' }, { id: 'rounded', name: 'Rounded' }, { id: 'serif', name: 'Serif' }])),
        line('Background', null, pick('Background', 'backdrop', [{ id: 'plain', name: 'Plain' }, { id: 'noodles', name: 'Noodles' }])))]],
    motion: ['Motion and sound', () => [
      section('Motion', line('Animations', 'If your Mac is set to reduce motion, there are none.', pick('Animations', 'motion', [{ id: 'lively', name: 'Lively' }, { id: 'calm', name: 'Calm' }, { id: 'none', name: 'None' }]))),
      section('Sound', line('Small sounds', 'When you tick something or answer a quiz.', toggle('Small sounds', settings.get('sounds'), (on) => { settings.set('sounds', on); play('done'); })))]],
    menu: ['Main menu', () => [
      section('What to show', SHELVES.map((name) => line(name, null, toggle(name, !settings.get('hidden').includes(name), hide(name)))), line('Activity', 'What you ticked each day.', toggle('Activity', settings.get('activity'), set('activity'))))]],
    study: ['Studying', () => [
      section('Pages', line('Page colours', 'For your PDFs, scanned pages and questions.', pick('Page colours', 'pages', [{ id: 'own', name: 'As they are' }, { id: 'theme', name: 'Match the theme' }])),
        line('Open subtopics with', null, pick('Open subtopics with', 'two', [{ id: true, name: 'Two sides' }, { id: false, name: 'One side' }]))),
      section('Along the way', line('After Mark done', null, pick('After Mark done', 'after', [{ id: 'stay', name: 'Stay here' }, { id: 'next', name: 'Go to the next one' }])),
        line('Chat about a page', null, pick('Chat about a page', 'chat', [{ id: 'bottom', name: 'Under it' }, { id: 'side', name: 'Beside it' }])))]],
    exams: ['Exam dates', () => section('Exam dates', exams.length ? exams : h('p', { class: 'soft' }, 'Each module you add gets one here.'))],
    assistant: ['Study assistant', () => assistant.el],
    modules: ['Modules', () => section('Modules', h('p', { class: 'soft' }, 'Kept in Noodle’s own folder on this Mac. They work offline.'), folder.git && where, h('div', { class: 'key' }, h('span', {}, h('button', { type: 'button', class: 'btn', onclick: () => go({ view: 'add' }) }, 'Add a module'), ' ', folder.git && update)))],
    keys: ['Shortcuts', () => section('Shortcuts', h('dl', { class: 'keys' }, KEYS.map(([name, keys]) => h('div', {}, h('dt', {}, name), h('dd', {}, keys.split(' ').map((k) => h('kbd', {}, k)))))))],
  };
  const main = h('main', { class: 'settings-main' });
  const names = Object.keys(PARTS);
  const buttons = names.map((id) => h('button', { type: 'button', role: 'tab', onclick: () => show(id) }, PARTS[id][0]));
  const nav = h('nav', { class: 'settings-nav', role: 'tablist', 'aria-orientation': 'vertical', 'aria-label': 'Settings' }, buttons);
  const place = slider(nav);
  const made = new Map();
  function show(id) {
    state.part = id;
    buttons.forEach((b, i) => b.setAttribute('aria-selected', String(names[i] === id)));
    place();
    if (!made.has(id)) made.set(id, h('div', { class: 'settings-part' }, PARTS[id][1]()));
    main.replaceChildren(made.get(id));
    el.scrollTop = 0;
  }
  const el = h('div', { class: 'screen settings settings-page' },
    h('header', { class: 'topbar drag' }, iconButton('left', 'Back', back), h('strong', {}, 'Settings')),
    h('div', { class: 'settings-cols' }, nav, main));
  // A module's exam date and the assistant can be asked for by name. Otherwise it opens where you left it.
  show(state.part || (state.focus === 'key' ? 'assistant' : state.focus ? 'exams' : 'look'));
  return { el, destroy: assistant.destroy };
}
