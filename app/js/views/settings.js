import { h, iconButton } from '../dom.js';
import { reveal } from '../widgets.js';
import { ASSISTANTS, THEMES, gb } from '../settings.js';
import { countdown, longDate, validDate } from '../dates.js';
import { partRow } from './ask.js';

const choice = (name, options, current, pick, className) => {
  const buttons = options.map((o) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(o.id === current), 'data-theme': className === 'themes' ? o.id : null, onclick: () => {
    for (const b of buttons) b.setAttribute('aria-checked', 'false');
    buttons[options.indexOf(o)].setAttribute('aria-checked', 'true');
    pick(o.id);
  } }, className === 'themes' && h('span', { class: 'swatch', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), h('span', {}, o.name)));
  return h('div', { class: className, role: 'radiogroup', 'aria-label': name }, buttons);
};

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
    const kept = mac.model.got + mac.pages.got;
    const working = !!(mac.model.busy || mac.pages.busy);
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
    choice('Who answers', ASSISTANTS, tutor.who(), (id) => tutor.setWho(id), 'segments'), folds);
  if (focus) requestAnimationFrame(() => { el.scrollIntoView({ block: 'nearest' }); panes[tutor.who()].focus?.(); });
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
  const el = h('div', { class: 'screen settings' },
    h('header', { class: 'topbar drag' }, iconButton('left', 'Back', back), h('strong', {}, 'Settings')),
    h('main', { class: 'settings-main' },
      h('section', {}, h('h2', {}, 'Colour theme'), choice('Colour theme', THEMES, settings.get('theme'), (id) => settings.set('theme', id), 'themes')),
      h('section', {}, h('h2', {}, 'Pages'), choice('Pages', [{ id: 'dark', name: 'Match the theme' }, { id: 'white', name: 'White paper' }], settings.get('pages'), (id) => settings.set('pages', id), 'segments')),
      h('section', {}, h('h2', {}, 'Exam dates'), exams.length ? exams : h('p', { class: 'soft' }, 'Each module you add gets one here.')),
      assistant.el,
      h('section', {}, h('h2', {}, 'Modules'), h('p', { class: 'soft' }, 'Kept in Noodle’s own folder on this Mac. They work offline.'), folder.git && where, h('div', { class: 'key' }, h('span', {}, h('button', { type: 'button', class: 'btn', onclick: () => go({ view: 'add' }) }, 'Add a module'), ' ', folder.git && update)))));
  return { el, destroy: assistant.destroy };
}
