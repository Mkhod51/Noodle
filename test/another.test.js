import test from 'node:test';
import assert from 'node:assert/strict';
import { askAnother, createAnothers, makeAnother, plainLetters, readAnother, sooner } from '../app/js/another.js';
import { createTalk } from '../app/js/setup/mac/talk.js';

const maths = () => [];
const old = { question: 'Find $2 + 3$.', answer: '5', name: 'Adding' };
// Plays the model: `script` says what each kind of question gets, in order, and keeps giving the last.
const play = (script, asked = []) => async (body) => {
  asked.push(body);
  const list = script[body.kind];
  const said = list.length > 1 ? list.shift() : list[0];
  return typeof said === 'string' ? { ok: true, text: said } : said;
};
const make = (script, asked, steps = []) => makeAnother(old, { talk: createTalk({ ask: play(script, asked), maths }), maths, say: (s) => steps.push(s) });
const no = { ok: true, letters: { No: 0, Yes: -9 } };

test('a new question is given with its answer once two tries at it agree', async () => {
  const asked = [];
  const got = await make({ another: ['Find $4 + 5$.'], answer: ['Add them.\n\nANSWER: $9$'], same: [no] }, asked);
  assert.equal(got.question, 'Find $4 + 5$.');
  assert.match(got.answer, /9/);
  assert.equal(asked.filter((b) => b.kind === 'answer').length, 2);
  assert.doesNotMatch(JSON.stringify(asked.filter((b) => b.kind === 'answer')), /2 \+ 3/);
});

test('one whose answers never agree isn’t shown, and another is written', async () => {
  const wild = ['$1$', '$2$', '$3$', '$4$'].map((x) => `So.\n\nANSWER: ${x}`);
  const got = await make({ another: ['Find $4 + 5$.', 'Find $6 + 7$.'], answer: [...wild.slice(0, 3), 'So.\n\nANSWER: $13$'], think: [wild[3]], same: [no] });
  assert.equal(got.question, 'Find $6 + 7$.');
});

test('nothing is given when nothing checks out', async () => {
  const steps = [];
  assert.equal(await make({ another: ['Find the length shown in the figure.'], answer: ['x'], same: [no] }, [], steps), null);
  assert.equal(steps.length, 4);
});

test('a statement to prove has to be true first', async () => {
  const got = await make({ another: ['Prove that every odd number is prime.', 'Show that $2n$ is even.'], think: ['9 is odd.\nVERDICT: FALSE', 'VERDICT: TRUE', 'VERDICT: TRUE', 'It is $2n$.\n\nANSWER: $2n$ is even'], answer: ['It is $2n$.\n\nANSWER: $2n$ is even'], same: [{ ok: true, letters: { Yes: 0, No: -9 } }] });
  assert.equal(got.question, 'Show that $2n$ is even.');
});

test('questions that can’t stand alone are turned away', () => {
  const read = (text, had) => readAnother(text, { question: old.question, had });
  assert.equal(read('**Question:** Find $4 + 5$.'), 'Find $4 + 5$.');
  assert.equal(read('IDEA: 4 and 5 make 9.\nQUESTION: Find $4 + 5$.'), 'Find $4 + 5$.');
  for (const bad of ['Find $2+3$.', 'Prove that $x + y$ is odd.\n\n(Note: I must correct this one.)', 'Use the diagram above to find the angle.', 'As in the previous question, find the sum.', 'Find the largest of these and then', 'Find $4 + 5$.\nAnswer: 9.', '']) assert.equal(read(bad), '', bad);
  assert.equal(read('Find $4 + 5$.', ['Find $4+5$.']), '');
  assert.equal(readAnother('Prove that the sum of any two odd integers is even.', { question: 'Prove that the sum of two odd integers is even.' }), '');
  assert.match(askAnother({ ...old, had: ['Find $4 + 5$.'], seed: 2 }).messages[0].parts[0].text, /already_written/);
});

test('a long think is kept shorter, as somebody is waiting', () => {
  const most = sooner((body) => body.most);
  assert.deepEqual([most({ think: true, most: 5800 }), most({ most: 2600 }), most({ think: true, most: 900 })], [3000, 2600, 900]);
});

test('a company’s yes or no stands in for how likely each was', async () => {
  const ask = plainLetters(async () => ({ ok: true, text: 'Yes.' }));
  assert.deepEqual((await ask({ letters: true })).letters, { Yes: 0, No: -20 });
  assert.equal((await ask({})).letters, undefined);
});

const q = { id: 'q1' };
const store = (ask, more = {}) => createAnothers({ ask: (body) => ({ done: ask(body), stop() {} }), textOf: async () => ({ question: old.question, answer: '5' }), pagesOn: async () => [], onMac: () => true, ...more });
const settled = (all, key) => new Promise((done) => { const off = all.watch(key, () => { if (!all.of(key).busy) { off(); done(all.of(key)); } }); });

test('what was made is kept, and one that fails says why', async () => {
  const all = store(play({ another: ['Find $4 + 5$.'], answer: ['ANSWER: $9$\n'], same: [no] }));
  all.start('m/q1', { id: 'm' }, { name: 'Adding' }, q);
  assert.equal(all.of('m/q1').busy, true);
  await settled(all, 'm/q1');
  const off = store(async () => ({ ok: false, why: 'offline' }));
  off.start('m/q1', { id: 'm' }, { name: 'Adding' }, q);
  assert.equal((await settled(off, 'm/q1')).problem, 'offline');
  const blank = store(null, { textOf: async () => ({ question: '', answer: '' }) });
  blank.start('m/q1', { id: 'm' }, { name: 'Adding' }, q);
  assert.equal((await settled(blank, 'm/q1')).problem, 'words');
});

test('stopping leaves nothing behind, and the next one still gets its turn', async () => {
  let free;
  const ask = play({ another: ['Find $4 + 5$.'], answer: ['Add.\n\nANSWER: $9$'], same: [no] });
  let first = true;
  const all = createAnothers({ ask: (body) => { if (!first) return { done: ask(body), stop() {} }; first = false; return { done: new Promise((r) => { free = r; }), stop: () => free({ ok: false, why: 'stopped' }) }; }, textOf: async () => ({ question: old.question, answer: '5' }), pagesOn: async () => [], onMac: () => true });
  all.start('m/a', { id: 'm' }, { name: 'Adding' }, { id: 'a' });
  await new Promise((r) => setTimeout(r, 5));
  all.stop('m/a');
  assert.deepEqual([all.of('m/a').busy, all.of('m/a').problem, all.of('m/a').made.length], [false, null, 0]);
  all.start('m/b', { id: 'm' }, { name: 'Adding' }, { id: 'b' });
  const b = await settled(all, 'm/b');
  assert.equal(b.made.length, 1);
  assert.equal(all.of('m/a').problem, null);
});
