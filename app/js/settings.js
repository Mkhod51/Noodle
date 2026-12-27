export const THEMES = [
  { id: 'sage', name: 'Sage' },
  { id: 'steel', name: 'Steel' },
  { id: 'sand', name: 'Sand' },
  { id: 'rose', name: 'Rose' },
  { id: 'mono', name: 'Mono' },
  { id: 'paper', name: 'Paper' },
];

const DEFAULTS = { theme: 'sage', pages: 'dark', split: 50, two: true, zoom: 1, chat: 'bottom', chatWidth: 38 };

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

export function createSettings(saved, save, root = document.documentElement) {
  const now = { ...DEFAULTS, ...saved };
  if (!THEMES.some((t) => t.id === now.theme)) now.theme = DEFAULTS.theme;
  if (!['bottom', 'side'].includes(now.chat)) now.chat = DEFAULTS.chat;
  // Not set is its own answer: see assistant() above.
  if (!ASSISTANTS.some((a) => a.id === now.assistant)) delete now.assistant;
  const apply = () => {
    root.dataset.theme = now.theme;
    root.dataset.pages = now.pages;
  };
  // Colours change all at once, instead of buttons fading after the background.
  const applyAtOnce = () => {
    root.classList.add('still');
    apply();
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove('still')));
  };
  apply();
  return {
    get: (key) => now[key],
    set(key, value) {
      now[key] = value;
      save('settings', now);
      if (key === 'theme') applyAtOnce(); else apply();
    },
  };
}
