import test from 'node:test';
import assert from 'node:assert/strict';
import { createSettings, assistant, partState, roomFor, gb, soFar, createPace, timeLeft } from '../app/js/settings.js';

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
