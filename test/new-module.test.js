import test from 'node:test';
import assert from 'node:assert/strict';
import { skeleton } from '../scripts/new-module.js';
import { problems } from '../scripts/check-modules.js';

test('a new module starts valid, with its PDFs grouped by folder', () => {
  const mod = skeleton('CS258', 'Database Systems', ['CS258/Textbook.pdf', 'CS258/notes/week_1.pdf', 'CS258/notes/week_2.pdf']);
  assert.deepEqual(problems(mod), []);
  assert.deepEqual(mod.files.map((f) => [f.name, f.files.map((x) => x.name)]), [['Textbook', ['Textbook']], ['notes', ['week 1', 'week 2']]]);
});
