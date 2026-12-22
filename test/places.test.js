import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlaces, fromAnchor, hasFile, toAnchor } from '../app/js/places.js';

const mod = { id: 'm', subtopics: [{ id: 'a' }, { id: 'b' }], files: [{ files: [{ file: 'x.pdf' }] }] };

test('each subtopic keeps its own place, and the last one is remembered after a restart', () => {
  let saved;
  const places = createPlaces(undefined, (_k, v) => { saved = structuredClone(v); });
  assert.equal(places.last([mod]), null);
  places.visit(mod, { sub: mod.subtopics[1] });
  places.keep(mod, { sub: mod.subtopics[1] }, [{ active: 'notes' }]);
  const again = createPlaces(saved, () => {});
  assert.equal(again.last([mod]).sub.id, 'b');
  assert.deepEqual(again.sides(mod, { sub: mod.subtopics[1] }), [{ active: 'notes' }]);
  assert.deepEqual(again.sides(mod, { sub: mod.subtopics[0] }), []);
});

test('a place that no longer exists is not offered', () => {
  const at = (last) => createPlaces({ last }, () => {}).last([mod]);
  assert.equal(at({ mod: 'm', sub: 'gone' }), null);
  assert.equal(at({ mod: 'gone', sub: 'a' }), null);
  assert.equal(at({ mod: 'm', file: 'y.pdf' }), null);
  assert.equal(at({ mod: 'm', file: 'x.pdf' }).file, 'x.pdf');
  assert.equal(hasFile(mod, 'y.pdf'), false);
});

test('a scroll position lands on the same part of the same page at another size', () => {
  const boxes = [{ top: 20, height: 100 }, { top: 140, height: 100 }, { top: 260, height: 100 }];
  const twice = boxes.map((b) => ({ top: b.top * 2, height: b.height * 2 }));
  assert.deepEqual(toAnchor(boxes, 190), [1, 0.5]);
  assert.equal(fromAnchor(twice, toAnchor(boxes, 190)), 380);
  assert.equal(fromAnchor(boxes, toAnchor(boxes, 0)), 0);
  assert.equal(fromAnchor([], [3, 0.5]), 0);
  assert.equal(fromAnchor(boxes, [9, 0]), 260);
});
