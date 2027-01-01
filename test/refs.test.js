import test from 'node:test';
import assert from 'node:assert/strict';
import { createRefs, hasFile, placeOf } from '../app/js/refs.js';

const mod = { id: 'cs', subtopics: [{ id: 'a' }, { id: 'b' }], files: [{ files: [{ name: 'X', file: 'x.pdf' }] }] };
const [a, b] = mod.subtopics;

test('recent places are newest first, without repeats, up to the limit', () => {
  let kept;
  const recent = createRefs(undefined, (list) => { kept = list; }, { newestFirst: true, limit: 2 });
  recent.add({ mod, sub: a });
  recent.add({ mod, sub: b });
  recent.add({ mod, sub: a });
  assert.deepEqual(kept, [{ mod: 'cs', sub: 'a' }, { mod: 'cs', sub: 'b' }]);
  recent.add({ mod, file: 'x.pdf' });
  assert.deepEqual(kept, [{ mod: 'cs', file: 'x.pdf' }, { mod: 'cs', sub: 'a' }]);
});

test('pins stay in the order they were added and can be taken off', () => {
  const pins = createRefs([{ mod: 'cs', sub: 'b' }], () => {});
  pins.add({ mod, file: 'x.pdf' });
  assert.deepEqual(pins.places([mod]).map((p) => p.sub?.id || p.file), ['b', 'x.pdf']);
  pins.remove({ mod, sub: b });
  assert.equal(pins.has({ mod, sub: b }), false);
  assert.equal(pins.has({ mod, file: 'x.pdf' }), true);
});

test('a new pin takes the place of the oldest when there is no room', () => {
  const pins = createRefs([{ mod: 'cs', sub: 'b' }, { mod: 'cs', sub: 'a' }], () => {}, { limit: 2 });
  pins.add({ mod, file: 'x.pdf' });
  assert.deepEqual(pins.places([mod]).map((p) => p.sub?.id || p.file), ['a', 'x.pdf']);
});

test('places that have gone are left out', () => {
  assert.equal(placeOf([mod], { mod: 'gone', sub: 'a' }), null);
  assert.equal(placeOf([mod], { mod: 'cs', sub: 'gone' }), null);
  assert.equal(placeOf([mod], { mod: 'cs', file: 'gone.pdf' }), null);
  assert.equal(placeOf([mod], null), null);
  assert.equal(hasFile(mod, 'x.pdf'), true);
});
