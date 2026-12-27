export const THEMES = [
  { id: 'sage', name: 'Sage' },
  { id: 'steel', name: 'Steel' },
  { id: 'sand', name: 'Sand' },
  { id: 'rose', name: 'Rose' },
  { id: 'mono', name: 'Mono' },
  { id: 'paper', name: 'Paper' },
];

const DEFAULTS = { theme: 'sage', pages: 'dark', split: 50, two: true, zoom: 1, chat: 'bottom', chatWidth: 38 };

export function createSettings(saved, save, root = document.documentElement) {
  const now = { ...DEFAULTS, ...saved };
  if (!THEMES.some((t) => t.id === now.theme)) now.theme = DEFAULTS.theme;
  if (!['bottom', 'side'].includes(now.chat)) now.chat = DEFAULTS.chat;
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
