import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { createRequire } from 'node:module';
import { createHeard, extractHints, height, insert } from '../app/js/listen.js';

const { createListening } = createRequire(import.meta.url)('../app/main/listening.cjs');
const settle = () => new Promise((resolve) => setImmediate(() => setImmediate(resolve)));

function rig({ status = 'granted', yes = true, bin = 'listen', lastWords } = {}) {
  const sent = [];
  const helpers = [];
  let asked = 0;
  const listening = createListening({
    bin,
    lastWords,
    access: { status: () => status, ask: async () => { asked += 1; return yes; } },
    spawn(_bin, _args, options) {
      const child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), killed: false, options });
      child.kill = () => { child.killed = true; };
      helpers.push(child);
      return child;
    },
    send: (page, event) => sent.push([page, event]),
  });
  return { listening, sent, helpers, asked: () => asked };
}

test('asks for the microphone only when the Mac has not been asked before', async () => {
  const first = rig({ status: 'not-determined' });
  assert.deepEqual(await first.listening.start('page'), { ok: true });
  assert.equal(first.asked(), 1);
  const again = rig();
  assert.deepEqual(await again.listening.start('page'), { ok: true });
  assert.equal(again.asked(), 0);
});

test('starts nothing without permission, or without a helper', async () => {
  for (const options of [{ status: 'denied' }, { status: 'restricted' }, { status: 'not-determined', yes: false }]) {
    const { listening, helpers } = rig(options);
    assert.deepEqual(await listening.start('page'), { ok: false, why: 'mic' });
    assert.equal(helpers.length, 0);
  }
  assert.deepEqual(await rig({ bin: null }).listening.start('page'), { ok: false, why: 'nolisten' });
});

test('passes on sound as it was recorded, and words as they come, even in halves', async () => {
  const r = rig();
  await r.listening.start('page');
  const child = r.helpers[0];
  r.listening.sound('page', Int16Array.of(1, -2));
  r.listening.sound('another page', Int16Array.of(9));
  r.listening.sound('page', 'not sound');
  assert.deepEqual([...child.stdin.read()], [1, 0, 254, 255]);
  child.stdout.write('{"text":"x squ');
  child.stdout.write('ared","final":false}\n{"text":"x squared","final":true}\nnot json\n');
  await settle();
  assert.deepEqual(r.sent, [['page', { text: 'x squared', final: false }], ['page', { text: 'x squared', final: true }]]);
});

test('ends once: after its last words, on an error, or when it takes too long', async () => {
  const done = rig();
  await done.listening.start('page');
  done.listening.stop('page');
  assert.equal(done.helpers[0].stdin.writableEnded, true);
  done.helpers[0].stdout.write('{"text":"over two","final":true}\n');
  await settle();
  done.helpers[0].emit('close', 0);
  assert.deepEqual(done.sent.map(([, e]) => e), [{ text: 'over two', final: true }, { end: true, why: null }]);

  const refused = rig();
  await refused.listening.start('page');
  refused.helpers[0].stdout.write('{"error":"language"}\n');
  await settle();
  refused.helpers[0].emit('close', 1);
  assert.deepEqual(refused.sent, [['page', { end: true, why: 'language' }]]);

  const broke = rig();
  await broke.listening.start('page');
  broke.helpers[0].emit('close', 1);
  assert.deepEqual(broke.sent, [['page', { end: true, why: 'other' }]]);

  const slow = rig({ lastWords: 5 });
  await slow.listening.start('page');
  slow.listening.stop('page');
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual(slow.sent, [['page', { end: true, why: null }]]);
  assert.equal(slow.helpers[0].killed, true);
});

test('only one page listens at a time', async () => {
  const { listening, sent, helpers } = rig();
  await listening.start('page');
  await listening.start('card');
  assert.equal(helpers[0].killed, true);
  assert.deepEqual(sent, [['page', { end: true, why: null }]]);
  helpers[0].emit('close', null);
  assert.equal(sent.length, 1);
});

test('spoken words go in at the cursor, with spaces only where they are missing', () => {
  assert.deepEqual(insert('', 'Hello', ''), { text: 'Hello', end: 5 });
  assert.deepEqual(insert('so', 'x is 3', 'then'), { text: 'so x is 3 then', end: 9 });
  assert.deepEqual(insert('so ', 'x', ' then'), { text: 'so x then', end: 4 });
  assert.deepEqual(insert('so', ', yes', ''), { text: 'so, yes', end: 7 });
  assert.deepEqual(insert('so', '', 'then'), { text: 'sothen', end: 2 });
});

test('guesses are replaced until they are final, then kept', () => {
  const heard = createHeard();
  heard.add({ text: 'the very', final: false });
  heard.add({ text: 'the variance', final: false });
  assert.equal(heard.text(), 'the variance');
  heard.add({ text: 'The variance is two.', final: true });
  heard.add({ text: ' so', final: false });
  assert.equal(heard.text(), 'The variance is two. so');
});

test('louder is taller, silence is flat', () => {
  assert.equal(height(0), 0);
  assert.equal(height(1), 1);
  assert.ok(height(0.02) > 0.3 && height(0.02) < height(0.1));
});

test('passes vocabulary hints to the helper and forwards its ready signal', async () => {
  const r = rig();
  await r.listening.start('page', ['eigenvalues', '', 'Markov chain']);
  assert.deepEqual(JSON.parse(r.helpers[0].options.env.NOODLE_HINTS), ['eigenvalues', 'Markov chain']);
  r.helpers[0].stdout.write('{"ready":true}\n');
  await settle();
  assert.deepEqual(r.sent, [['page', { ready: true }]]);
});

test('joining speech chunks avoids stray spaces before punctuation', () => {
  const heard = createHeard();
  heard.add({ text: 'The variance is two', final: true });
  heard.add({ text: '.', final: true });
  heard.add({ text: 'Is that right', final: true });
  heard.add({ text: '?', final: true });
  assert.equal(heard.text(), 'The variance is two. Is that right?');
});

test('extractHints pulls domain words and speakable LaTeX symbols while skipping stopwords', () => {
  const hints = extractHints([
    'Linear Algebra',
    'Find the eigenvalues of a Markov chain with \\lambda and \\frac{1}{2} using BFS.',
  ]);
  assert.ok(hints.includes('Linear Algebra'));
  assert.ok(hints.includes('lambda'));
  assert.ok(hints.includes('eigenvalues'));
  assert.ok(hints.includes('Markov chain'));
  assert.ok(hints.includes('BFS'));
  assert.ok(!hints.includes('frac'));
  assert.ok(!hints.includes('Find'));
  assert.ok(!hints.includes('with'));
});
