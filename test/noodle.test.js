import test from 'node:test';
import assert from 'node:assert/strict';
import { shapeOf, track } from '../app/js/noodle.js';

// Follows a track and says where it goes.
function follow(d) {
  let [x, y] = [0, 0];
  const at = [];
  for (const [, cmd, rest] of d.matchAll(/([MHVa])([^MHVa]*)/g)) {
    const n = rest.trim().split(/[\s,]+/).map(Number);
    if (cmd === 'M') [x, y] = n;
    if (cmd === 'H') { assert.ok(n[0] >= x - 0.11, `goes back from ${x} to ${n[0]}`); [x] = n; }
    if (cmd === 'V') [y] = n;
    if (cmd === 'a') { x += n[5]; y += n[6]; }
    at.push([x, y]);
  }
  return at;
}

test('a track starts and ends on the same line and stays inside its picture', () => {
  for (const name of ['phy101', 'bio120', 'x', 'A long name with spaces', '']) {
    const box = { width: 480, height: 64, band: 16, turn: 15 };
    const at = follow(track({ ...box, ...shapeOf(name) }));
    const low = box.height - box.band / 2 - 1;
    assert.deepEqual([at[0], at.at(-1)], [[0, low], [box.width, low]]);
    for (const [x, y] of at) assert.ok(x >= 0 && x <= box.width && y >= box.band / 2 && y <= low + 0.11, `${name}: ${x}, ${y}`);
  }
});

test('a module always gets the same shape', () => {
  assert.deepEqual(shapeOf('cs101'), shapeOf('cs101'));
  assert.notDeepEqual(shapeOf('cs101'), shapeOf('cs102'));
  for (const id of ['a', 'b', 'c', 'd']) { const { loops } = shapeOf(id); assert.ok(loops.length >= 2 && loops.length <= 4); }
});
