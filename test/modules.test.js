import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { problems } from '../scripts/check-modules.js';

const read = (id) => JSON.parse(fs.readFileSync(new URL(`../modules/${id}.json`, import.meta.url), 'utf8'));

for (const id of read('index')) test(`${id} is well formed`, () => assert.deepEqual(problems(read(id)), []));

test('the checker notices a missing page and a repeated id', () => {
  const mod = read('cs275');
  mod.topics[1].id = mod.topics[0].id;
  const found = problems(mod, () => 1);
  assert.ok(found.some((x) => x.includes('used twice')));
  assert.ok(found.some((x) => x.includes('has no page')));
});
