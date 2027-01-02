import test from 'node:test';
import assert from 'node:assert/strict';
import { clock, createExams, span } from '../app/js/exam.js';

const store = (data = {}) => ({ data, sets: 0, get(k) { return data[k]; }, set(k, v) { this.sets += 1; data[k] = structuredClone(v); } });
const mod = { id: 'm' };
const paper = { file: 'M/Mock.pdf', name: 'Mock' };
const part = (id, of) => ({ q: { id }, sub: {}, only: `(${id})`, of });
const list = [{ number: '1', name: 'Question 1', parts: [part('a', 4), part('b', 6)] }, { number: '2', name: 'Question 2', parts: [part('c', 10)] }];
const says = (replies, asked = []) => (body) => { asked.push(body); const said = replies.shift(); return { done: Promise.resolve(typeof said === 'string' ? { ok: true, text: said } : said), stop() {} }; };
const make = (saved, ask) => createExams({ saved, ask, textOf: async () => ({ question: 'Q', official: '', answer: 'A' }), now: () => new Date(2030, 0, 5) });

test('the clock runs while the paper is open, stops when it is left, and skips time asleep', () => {
  const saved = store();
  const exams = make(saved, says([]));
  exams.begin(mod, paper, 90);
  for (const s of [0, 1, 2, 3]) exams.tick(s * 1000);
  assert.equal(exams.sitting().used, 3);
  exams.tick(9000 * 1000);
  assert.equal(exams.sitting().used, 3);
  const before = saved.sets;
  for (let s = 9001; s <= 9030; s += 1) exams.tick(s * 1000);
  assert.equal(saved.sets - before, 1);
  assert.equal(createExams({ saved, ask: null, textOf: null }).sitting().used >= 20, true);
});

test('a paper is marked a part at a time, and what was left out gets nothing', async () => {
  const saved = store();
  const asked = [];
  const exams = make(saved, says(['MARKS: 3\nLOST: A sign.', 'What?', 'MARKS: 6\nLOST: nothing'], asked));
  exams.begin(mod, paper, 90);
  exams.working('1').text = 'my working';
  const id = exams.handIn(list, null);
  assert.equal(exams.sitting(), null);
  assert.deepEqual(exams.result(id).marks.c, { of: 10, got: 0, tried: false });
  await exams.mark(id, mod, list);
  assert.deepEqual(exams.result(id).marks.a, { of: 4, tried: true, got: 3, why: 'A sign.' });
  // A reply with no marks in it is asked for once more.
  assert.equal(exams.result(id).marks.b.got, 6);
  assert.deepEqual(asked.map((b) => b.seed), [undefined, undefined, 7]);
  assert.doesNotMatch(JSON.stringify(saved.data), /my working/);
});

test('marking that stops can be carried on with, and the student’s own mark is kept', async () => {
  const exams = make(store(), says([{ ok: false, why: 'busy' }, 'MARKS: 1\nLOST: Most of it.', 'MARKS: 2\nLOST: Some.']));
  exams.begin(mod, paper, 90);
  exams.working('1').text = 'w';
  const id = exams.handIn(list, null);
  await exams.mark(id, mod, list);
  assert.equal(exams.trouble(id), 'busy');
  await exams.mark(id, mod, list);
  assert.equal(exams.trouble(id), null);
  exams.setMark(id, { id: 'a' }, 99);
  assert.deepEqual([exams.result(id).marks.a.got, exams.result(id).marks.a.mine, exams.result(id).marks.b.got], [4, true, 2]);
});

test('a new paper to mark takes over from the one being marked', async () => {
  let finish;
  const asks = [() => ({ done: new Promise((r) => { finish = r; }), stop: () => finish({ ok: false, why: 'stopped' }) }), ...Array(2).fill(() => ({ done: Promise.resolve({ ok: true, text: 'MARKS: 1\nLOST: x' }), stop() {} }))];
  let n = 0;
  const exams = createExams({ saved: store(), ask: () => asks.shift()(), textOf: async () => ({ question: 'Q', official: '', answer: 'A' }), now: () => new Date(2030, 0, 5, 0, 0, n++) });
  const hand = () => { exams.begin(mod, paper, 90); exams.working('1').text = 'w'; return exams.handIn(list, null); };
  const one = hand();
  const first = exams.mark(one, mod, list);
  await new Promise((r) => setTimeout(r, 5));
  const two = hand();
  await exams.mark(two, mod, list);
  await first;
  assert.equal(exams.result(one).marks.a.got, undefined);
  assert.equal(exams.result(two).marks.b.got, 1);
  assert.equal(exams.trouble(one), null);
});

test('times are said plainly', () => {
  assert.deepEqual([clock(5400), clock(59), clock(-61)], ['1:30:00', '0:59', '+1:01']);
  assert.deepEqual([span(105), span(60), span(0)], ['1 hour 45 minutes', '1 hour', 'under a minute']);
});
