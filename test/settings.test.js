import test from 'node:test';
import assert from 'node:assert/strict';
import { createSettings } from '../app/js/settings.js';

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
