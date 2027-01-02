import assert from 'node:assert/strict';
import { test } from 'node:test';
import { settled, sure } from '../app/js/sure.js';

const body = (text = 'How much work is done?') => ({ messages: [{ role: 'user', parts: [{ text }] }] });

// A model that says its replies a few letters at a time, each one carrying on from `start`.
function model(...replies) {
  const asked = [];
  return {
    asked,
    connected(who, sent, onText) {
      asked.push(sent);
      const reply = replies[asked.length - 1];
      let stopped = false;
      const done = (async () => {
        for (let i = 0; i < reply.length && !stopped; i += 3) { await null; if (!stopped) onText(reply.slice(i, i + 3)); }
        return stopped ? { ok: false, why: 'stopped', who } : { ok: true, who };
      })();
      return { done, stop: () => { stopped = true; } };
    },
  };
}
async function said(m, who, sent) {
  const seen = [];
  const result = await sure(m.connected)(who, sent, (t) => seen.push(t)).done;
  return { text: seen.join(''), seen, result };
}

test('a wrong sum is put right before it is seen, and the model carries on from there', async () => {
  const m = model('The work is\n\n$$2 \\times 9.8 \\times 3 = 62.4$$\n\nso it is 62.4 J.', '$$\n\nso it is 58.8 J.');
  const { text, seen, result } = await said(m, 'mac', body());
  assert.equal(text, 'The work is\n\n$$2 \\times 9.8 \\times 3 = 58.8$$\n\nso it is 58.8 J.');
  assert.ok(seen.length > 5);
  assert.equal(m.asked[0].start, undefined);
  assert.equal(m.asked[1].start, 'The work is\n\n$$2 \\times 9.8 \\times 3 = 58.8');
  assert.equal(result.ok, true);
});

test('so is one in a sentence, and one at the very end', async () => {
  assert.equal((await said(model('That is 4 × 7 = 27 in all.', ' in all.'), 'mac', body())).text, 'That is 4 × 7 = 28 in all.');
  assert.equal((await said(model('That is 4 × 7 = 27', ''), 'mac', body())).text, 'That is 4 × 7 = 28');
});

test('a sum the student wrote is quoted as it is', async () => {
  const words = 'You wrote $4 \\times 7 = 27$, so look at that again.';
  const m = model(words);
  assert.equal((await said(m, 'mac', body('I got $4 \\times 7 = 27$'))).text, words);
  assert.equal(m.asked.length, 1);
  const nearly = 'You have $4 \\text{ N} \\times 7 \\text{ m} = 27 \\text{ J}$, so look at that again.';
  assert.equal((await said(model(nearly), 'mac', body('I think 4 times 7 is 27'))).text, nearly);
});

test('a company is left alone', async () => {
  const m = model('$4 \\times 7 = 27$');
  assert.equal((await said(m, 'claude', body())).text, '$4 \\times 7 = 27$');
});

test('stopping stops it, whichever part it is on', async () => {
  const m = model('$4 \\times 7 = 27$ and more', '$ and a lot more to say after that');
  let got = '';
  const run = sure(m.connected)('mac', body(), (t) => { got += t; if (got.includes('lot')) run.stop(); });
  assert.equal((await run.done).why, 'stopped');
  assert.equal(m.asked.length, 2);
  assert.ok(!got.includes('after'));
});

test('unfinished maths and numbers wait', () => {
  for (const [text, shown] of [['It is $x', 'It is '], ['It is $x$ and', 'It is $x$ and'], ['So 4 × 7 =', 'So '], ['In 1348 it', 'In 1348 it'], ['$$\n3', ''], ['It costs `$5` now', 'It costs `$5` now']]) {
    assert.equal(text.slice(0, settled(text)), shown, text);
  }
});
