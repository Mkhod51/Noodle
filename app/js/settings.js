// `light` themes have dark writing. `shade` is the colour behind everything, for the window before the page is drawn.
export const THEMES = [
  { id: 'noodle', name: 'Noodle', shade: '#141310' },
  { id: 'sage', name: 'Sage', shade: '#131514' },
  { id: 'steel', name: 'Steel', shade: '#14171b' },
  { id: 'midnight', name: 'Midnight', shade: '#0f1222' },
  { id: 'lagoon', name: 'Lagoon', shade: '#0d1919' },
  { id: 'plum', name: 'Plum', shade: '#19121d' },
  { id: 'rose', name: 'Rose', shade: '#171415' },
  { id: 'ember', name: 'Ember', shade: '#1a1210' },
  { id: 'sand', name: 'Sand', shade: '#171615' },
  { id: 'mono', name: 'Mono', shade: '#121212' },
  { id: 'yolk', name: 'Yolk', shade: '#ffca20', light: true },
  { id: 'paper', name: 'Paper', shade: '#e9eae7', light: true },
  { id: 'sky', name: 'Sky', shade: '#dfe8f2', light: true },
  { id: 'mint', name: 'Mint', shade: '#dcebe2', light: true },
  { id: 'blossom', name: 'Blossom', shade: '#f4e3e6', light: true },
];
export const isLight = (id) => !!THEMES.find((t) => t.id === id)?.light;

// Colours to use instead of the theme's own, one for dark themes and one for light ones, so both can be read.
export const ACCENTS = [
  { id: 'theme', name: 'The theme’s own' },
  { id: 'yellow', name: 'Yellow', dark: '#ffca20', light: '#7a5b00' },
  { id: 'orange', name: 'Orange', dark: '#f5a05a', light: '#a04a10' },
  { id: 'red', name: 'Red', dark: '#f08a80', light: '#b03328' },
  { id: 'pink', name: 'Pink', dark: '#ee94bd', light: '#a62f68' },
  { id: 'purple', name: 'Purple', dark: '#b9a2f2', light: '#6440b4' },
  { id: 'blue', name: 'Blue', dark: '#86b4f5', light: '#1f5fae' },
  { id: 'teal', name: 'Teal', dark: '#6fcfc4', light: '#0f6b63' },
  { id: 'green', name: 'Green', dark: '#93cf86', light: '#2f6d27' },
];

// What the main menu can show under the modules, and what can be turned off.
export const SHELVES = ['Today’s plan', 'Revisit', 'Pinned', 'Recent', 'Question of the day', 'Note'];

// Each setting with a list has to be one of it. The first is what a new student starts with.
const OPTIONS = {
  theme: THEMES.map((t) => t.id),
  other: ['paper', ...THEMES.map((t) => t.id)],
  follow: [false, true],
  accent: ACCENTS.map((a) => a.id),
  letters: ['plain', 'rounded', 'serif'],
  backdrop: ['plain', 'noodles'],
  motion: ['lively', 'calm', 'none'],
  sounds: [false, true],
  activity: [true, false],
  after: ['stay', 'next'],
  chat: ['bottom', 'side'],
  // Pages as the document looks, or in the theme's colours. Every save used to write 'dark', chosen or not, so these have
  // names of their own and everyone starts from the first.
  pages: ['own', 'theme'],
};
const DEFAULTS = { split: 50, two: true, zoom: 1, chatWidth: 38, hidden: [], ...Object.fromEntries(Object.entries(OPTIONS).map(([k, list]) => [k, list[0]])) };

// Which theme to show. When following the Mac, `theme` and `other` are one light and one dark, either way round.
export function themeNow({ theme, other, follow }, dark) {
  if (!follow) return theme;
  return [theme, other].find((id) => isLight(id) !== dark) || theme;
}

// Choosing a theme while following the Mac replaces the one of its kind.
export function choose({ theme, other, follow }, id) {
  if (!follow || isLight(id) === isLight(theme)) return { theme: id, other: !follow || isLight(other) !== isLight(id) ? other : theme };
  return { theme, other: id };
}

// Who can answer in the study assistant: the free model on this Mac, or a company you have a key for.
export const ASSISTANTS = [
  { id: 'mac', name: 'On this Mac' },
  { id: 'gemini', name: 'Gemini' },
  { id: 'openai', name: 'OpenAI' },
  { id: 'claude', name: 'Claude' },
];

// What was chosen, or what to start with. A saved Gemini key carries on being used, and so does Gemini
// where this copy of Noodle has no model to run.
export function assistant(chosen, keys, mac) {
  if (ASSISTANTS.some((a) => a.id === chosen)) return chosen;
  return keys.gemini || !mac ? 'gemini' : 'mac';
}

// Where a part of the free model has got to, from what model.cjs says about it:
// 'ready', 'new', 'paused', 'waiting', 'checking', 'downloading', or why it failed.
export function partState({ got, ready, busy, why }) {
  if (ready) return 'ready';
  if (busy) return busy;
  if (why && why !== 'stopped') return why;
  return got > 0 ? 'paused' : 'new';
}

// The room a download needs: what is left of it, and the spare that model.cjs insists on.
export const roomFor = ({ size, got }) => size - got + 1e9;

// Sizes as macOS counts them.
export function gb(bytes) {
  if (bytes < 1e8) return `${Math.round(bytes / 1e6)} MB`;
  const n = bytes / 1e9;
  return `${n >= 10 ? Math.round(n) : n.toFixed(1)} GB`;
}

export const soFar = ({ got, size }) => (size < 1e8 ? `${Math.round(got / 1e6)} of ${gb(size)}` : `${(got / 1e9).toFixed(1)} of ${gb(size)}`);

// Watches a download to say how many seconds are left, once its speed has had time to settle.
export function createPace(window = 20000, least = 5000) {
  let seen = [];
  return (got, size, now) => {
    if (seen.length && got < seen[seen.length - 1].got) seen = [];
    seen.push({ got, now });
    while (now - seen[0].now > window) seen.shift();
    const [first] = seen;
    if (now - first.now < least || got <= first.got) return null;
    return ((size - got) / (got - first.got)) * ((now - first.now) / 1000);
  };
}

export function timeLeft(seconds) {
  if (seconds === null) return '';
  if (seconds < 50) return 'Less than a minute left';
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes >= 90) return `About ${Math.round(minutes / 60)} hours left`;
  return `About ${minutes} minute${minutes === 1 ? '' : 's'} left`;
}

const looks = typeof matchMedia === 'undefined' ? null : matchMedia('(prefers-color-scheme: dark)');

export function createSettings(saved, save, root = document.documentElement) {
  const now = { ...DEFAULTS, ...saved };
  for (const [key, list] of Object.entries(OPTIONS)) if (!list.includes(now[key])) now[key] = DEFAULTS[key];
  if (!Array.isArray(now.hidden)) now.hidden = [];
  // Not set is its own answer: see assistant() above.
  if (!ASSISTANTS.some((a) => a.id === now.assistant)) delete now.assistant;
  const shown = () => themeNow(now, looks?.matches ?? true);
  const apply = () => {
    const theme = shown();
    const tone = isLight(theme) ? 'light' : 'dark';
    Object.assign(root.dataset, { theme, tone, pages: now.pages, letters: now.letters, motion: now.motion, backdrop: now.backdrop });
    const accent = ACCENTS.find((a) => a.id === now.accent)[tone];
    if (accent) { root.style?.setProperty('--accent', accent); root.style?.setProperty('--on-accent', tone === 'dark' ? '#141414' : '#ffffff'); }
    else { root.style?.removeProperty('--accent'); root.style?.removeProperty('--on-accent'); }
  };
  // Colours change all at once, instead of buttons fading after the background.
  const applyAtOnce = () => {
    root.classList.add('still');
    apply();
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('still')));
  };
  apply();
  looks?.addEventListener('change', () => { if (now.follow) applyAtOnce(); });
  const settings = {
    get: (key) => now[key],
    shown,
    shade: () => THEMES.find((t) => t.id === shown()).shade,
    set(key, value) {
      if (key === 'theme') Object.assign(now, choose(now, value)); else now[key] = value;
      // Following starts with one of each.
      if (key === 'follow' && value && isLight(now.theme) === isLight(now.other)) now.other = isLight(now.theme) ? 'noodle' : 'paper';
      save('settings', now);
      if (['theme', 'follow', 'accent'].includes(key)) applyAtOnce(); else apply();
    },
  };
  return settings;
}
