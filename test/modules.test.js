import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { problems } from '../scripts/check-modules.js';
import { moveModules } from '../scripts/move-modules.js';
import { loadModules, neighbour } from '../app/js/modules.js';
import { createProgress } from '../app/js/progress.js';

const made = (code = 'BIO101') => ({
  id: code.toLowerCase(), code, name: 'Made up', exam: { date: '2027-05-15' },
  topics: ['t01', 't02'].map((id) => ({ id, name: id, subtopics: [{ id: `${id}-01`, name: 'One', goal: 'g', notes: [{ file: `${code}/a.pdf`, pages: [1, 2] }], textbook: [], questions: [] }] })),
  files: [{ name: 'Lecture notes', files: [{ name: 'a', file: `${code}/a.pdf` }] }],
});

test('the checker notices a missing page and a repeated id', () => {
  assert.deepEqual(problems(made()), []);
  const mod = made();
  mod.topics[1].id = mod.topics[0].id;
  const found = problems(mod, () => 1);
  assert.ok(found.some((x) => x.includes('used twice')));
  assert.ok(found.some((x) => x.includes('has no page')));
  const q = (id) => ({ id, source: 'Sheet 1', question: [{ file: 'BIO101/a.pdf', page: 1, rect: [0, 0, 9, 9] }] });
  const twice = made();
  twice.topics.forEach((t) => { t.subtopics[0].questions = [q('s1')]; });
  assert.deepEqual(problems(twice), ['bio101: One: question id "s1" is used twice']);
});

test('modules are read again into the same list', async () => {
  const list = [];
  await loadModules(list, async () => ({ modules: [made('A1'), made('B2')] }));
  assert.equal(neighbour(list[0], list[0].subtopics[0], 1).id, 't02-01');
  const got = await loadModules(list, async () => ({ modules: [made('B2')], broken: ['A1'] }));
  assert.deepEqual([list.map((m) => m.id), got.broken], [['b2'], ['A1']]);
});

test('modules from an older Noodle move over with their ids, in order, once', () => {
  const from = fs.mkdtempSync(path.join(os.tmpdir(), 'noodle-'));
  const to = fs.mkdtempSync(path.join(os.tmpdir(), 'noodle-'));
  fs.writeFileSync(path.join(from, 'index.json'), '["b2","a1","c3"]');
  for (const code of ['A1', 'B2', 'C3']) fs.writeFileSync(path.join(from, `${code.toLowerCase()}.json`), JSON.stringify(made(code)));
  for (const code of ['A1', 'B2']) fs.mkdirSync(path.join(to, code));
  assert.deepEqual(moveModules(from, to).map((m) => m.moved), [true, true, false]);
  const { position, ...rest } = JSON.parse(fs.readFileSync(path.join(to, 'A1', 'module.json'), 'utf8'));
  assert.deepEqual([position, rest], [2, made('A1')]);
  assert.deepEqual(moveModules(from, to).map((m) => m.moved), [false, false, false]);
});

test('ticks move to the subtopics that replace an old one, and none are lost', () => {
  const saved = { done: { 'x/b-1': true, 'x/t09-01': true }, confidence: { 'x/b-1': 2 } };
  const p = createProgress(saved, () => {});
  p.carry({ id: 'x' }, { from: 'b-1', to: ['t01-01', 't01-02'] });
  assert.ok(p.isDone({ id: 'x' }, { id: 't01-01' }) && p.isDone({ id: 'x' }, { id: 't01-02' }) && p.isDone({ id: 'x' }, { id: 't09-01' }));
  // A page still open on the old one shows the tick, but nothing is saved under it any more.
  assert.deepEqual([p.isDone({ id: 'x' }, { id: 'b-1' }), saved.done], [true, { 'x/t09-01': true, 'x/t01-01': true, 'x/t01-02': true }]);
  assert.equal(p.confidence({ id: 'x' }, { id: 't01-02' }), 2);
});
