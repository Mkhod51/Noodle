import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ACCENTS, THEMES, choose, isLight, themeNow, createSettings, assistant, partState, roomFor, gb, soFar, createPace, timeLeft } from '../app/js/settings.js';

const root = () => ({ dataset: {} });

test('the chat sits under the pages unless you moved it', () => {
  const settings = createSettings(undefined, () => {}, root());
  assert.equal(settings.get('chat'), 'bottom');
  assert.equal(settings.get('chatWidth'), 38);
});

test('where the chat was put is kept, and saved when it changes', () => {
  const saved = [];
  const settings = createSettings({ chat: 'side', chatWidth: 45 }, (name, value) => saved.push([name, value.chat]), root());
  assert.equal(settings.get('chat'), 'side');
  assert.equal(settings.get('chatWidth'), 45);
  settings.set('chat', 'bottom');
  assert.deepEqual(saved, [['settings', 'bottom']]);
});

test('a place for the chat that does not exist falls back to the bottom', () => {
  for (const chat of ['left', '', null, 3]) assert.equal(createSettings({ chat }, () => {}, root()).get('chat'), 'bottom');
});

const none = { gemini: false, openai: false, claude: false };
const mac = { model: {}, pages: {} };

test('a new student starts with the model on their Mac, and someone with a Gemini key stays with Gemini', () => {
  assert.equal(assistant(undefined, none, mac), 'mac');
  assert.equal(assistant(undefined, { ...none, gemini: true }, mac), 'gemini');
  assert.equal(assistant(undefined, { ...none, openai: true }, mac), 'mac');
  assert.equal(assistant(undefined, none, null), 'gemini');
});

test('a choice that was made is kept, whatever keys there are', () => {
  for (const who of ['mac', 'gemini', 'openai', 'claude']) assert.equal(assistant(who, { ...none, gemini: true }, mac), who);
  assert.equal(assistant('mac', none, null), 'mac');
  assert.equal(assistant('bard', none, mac), 'mac');
});

test('an unknown saved choice is dropped, and nothing is saved until one is made', () => {
  const saved = [];
  const settings = createSettings({ assistant: 'bard' }, (_name, value) => saved.push({ ...value }), root());
  assert.equal(settings.get('assistant'), undefined);
  settings.set('zoom', 2);
  assert.equal('assistant' in saved[0], false);
  settings.set('assistant', 'claude');
  assert.equal(saved[1].assistant, 'claude');
});

test('where a part of the model has got to', () => {
  const part = { size: 10, got: 0, ready: false, busy: false, why: null };
  assert.equal(partState(part), 'new');
  assert.equal(partState({ ...part, got: 4 }), 'paused');
  assert.equal(partState({ ...part, got: 4, why: 'stopped' }), 'paused');
  assert.equal(partState({ ...part, why: 'stopped' }), 'new');
  assert.equal(partState({ ...part, got: 4, why: 'offline' }), 'offline');
  assert.equal(partState({ ...part, got: 4, busy: 'downloading' }), 'downloading');
  assert.equal(partState({ ...part, got: 10, busy: 'checking' }), 'checking');
  assert.equal(partState({ ...part, busy: 'waiting' }), 'waiting');
  assert.equal(partState({ ...part, got: 10, ready: true }), 'ready');
});

test('sizes read as they do on a Mac', () => {
  assert.equal(gb(2740937888), '2.7 GB');
  assert.equal(gb(672423616), '0.7 GB');
  assert.equal(gb(54.2e9), '54 GB');
  assert.equal(gb(3e6), '3 MB');
  assert.equal(soFar({ got: 1.2e9, size: 2740937888 }), '1.2 of 2.7 GB');
  assert.equal(roomFor({ got: 1e9, size: 3e9 }), 3e9);
});

test('time left is only said once the speed has settled', () => {
  const pace = createPace();
  assert.equal(pace(0, 1000, 0), null);
  assert.equal(pace(10, 1000, 2000), null);
  assert.equal(pace(50, 1000, 10000), 190);
  assert.equal(timeLeft(null), '');
  assert.equal(timeLeft(20), 'Less than a minute left');
  assert.equal(timeLeft(60), 'About 1 minute left');
  assert.equal(timeLeft(190), 'About 3 minutes left');
  assert.equal(timeLeft(3 * 3600), 'About 3 hours left');
});

test('following the Mac shows the light or the dark one of the two, whichever way round they were chosen', () => {
  assert.equal(themeNow({ theme: 'plum', other: 'sky', follow: true }, true), 'plum');
  assert.equal(themeNow({ theme: 'plum', other: 'sky', follow: true }, false), 'sky');
  assert.equal(themeNow({ theme: 'sky', other: 'plum', follow: true }, true), 'plum');
  assert.equal(themeNow({ theme: 'sky', other: 'plum', follow: false }, true), 'sky');
});

test('choosing a theme while following the Mac only replaces the one of its kind', () => {
  assert.deepEqual(choose({ theme: 'plum', other: 'sky', follow: true }, 'mint'), { theme: 'plum', other: 'mint' });
  assert.deepEqual(choose({ theme: 'plum', other: 'sky', follow: true }, 'ember'), { theme: 'ember', other: 'sky' });
  assert.equal(choose({ theme: 'plum', other: 'paper', follow: false }, 'mint').theme, 'mint');
});

test('a theme someone already had is kept, and anything unknown falls back', () => {
  const settings = createSettings({ theme: 'steel', motion: 'wild', hidden: 'Note', accent: 'beige' }, () => {}, root());
  assert.equal(settings.get('theme'), 'steel');
  assert.deepEqual([settings.get('motion'), settings.get('hidden'), settings.get('accent')], ['lively', [], 'theme']);
});

test('turning on following gives one light theme and one dark one', () => {
  for (const theme of ['yolk', 'plum']) {
    globalThis.requestAnimationFrame ||= () => {};
    const settings = createSettings({ theme, other: theme }, () => {}, { ...root(), classList: { add() {}, remove() {} } });
    settings.set('follow', true);
    assert.notEqual(isLight(settings.get('theme')), isLight(settings.get('other')));
  }
});

// The usual measure of whether writing can be read on a colour.
const light = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test('every theme has its colours, matches its shade, and can be read', () => {
  const css = readFileSync(new URL('../app/styles/themes.css', import.meta.url), 'utf8');
  for (const { id, shade } of THEMES) {
    const block = css.split(`[data-theme='${id}'] {`)[1].split('}')[0];
    const c = Object.fromEntries([...block.matchAll(/--([\w-]+): (#\w+)/g)].map(([, k, v]) => [k, v]));
    assert.equal(c.bg, shade, id);
    for (const on of ['bg', 'panel', 'raised']) {
      assert.ok(contrast(c.ink, c[on]) >= 7, `${id}: ink on ${on} ${contrast(c.ink, c[on])}`);
      assert.ok(contrast(c.soft, c[on]) >= (on === 'raised' ? 3.9 : 4.5), `${id}: soft on ${on} ${contrast(c.soft, c[on])}`);
    }
    assert.ok(contrast(c.accent, c['on-accent']) >= 4.5, `${id}: on accent`);
  }
  for (const a of ACCENTS.slice(1)) {
    assert.ok(contrast(a.dark, '#141414') >= 4.5, a.id);
    assert.ok(contrast(a.light, '#ffffff') >= 4.5, a.id);
  }
});

test('pages start in their own colours, even where the old look was saved without being chosen', () => {
  for (const pages of [undefined, 'dark', 'white']) assert.equal(createSettings({ ...(pages && { pages }) }, () => {}, root()).get('pages'), 'own');
  assert.equal(createSettings({ pages: 'theme' }, () => {}, root()).get('pages'), 'theme');
});
