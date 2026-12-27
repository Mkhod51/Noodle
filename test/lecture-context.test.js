import test from 'node:test';
import assert from 'node:assert/strict';
import { MOST_CHAT, chooseWords, clock, keywords, startOf } from '../app/js/lecture-context.js';

// An hour of made-up talk, a cue every eight seconds. Cue n starts at 8n seconds.
const cues = Array.from({ length: 450 }, (_, n) => ({ start: n * 8, end: n * 8 + 8, text: `filler${n} words for cue number ${n}` }));
const say = (n, text) => { const list = cues.map((c) => ({ ...c })); list[n].text = text; return list; };
const size = ({ before, after, elsewhere }) => before.length + after.length + elsewhere.length;

test('times read the way a player shows them', () => {
  assert.deepEqual([0, 9.9, 1390, 3723, null, -4].map(clock), ['0:00', '0:09', '23:10', '1:02:03', '0:00', '0:00']);
});

test('different forms of a word match', () => {
  const same = (a, b) => assert.deepEqual(keywords(a), keywords(b), `${a} ${b}`);
  same('sorting', 'sorted');
  same('bounds', 'bound');
  same('running', 'runs');
  same('Cauchy’s', 'cauchys');
  assert.deepEqual(keywords('What does this mean, and why?'), []);
});

test('the last three minutes go in full, with a little after', () => {
  const { before, after, elsewhere } = chooseWords(cues, { time: 1600, text: 'What is this?' });
  assert.match(before, /^\[23:36\] filler177 /);
  assert.match(before, /filler200 /);
  assert.doesNotMatch(before, /filler201 /);
  assert.match(after, /filler201 [\s\S]*filler202 /);
  assert.doesNotMatch(after, /filler203 /);
  assert.equal(elsewhere, '');
});

test('the last minute is only the last 60 to 90 seconds', () => {
  for (const time of [40, 1600, 1604.5, 3599]) {
    const { before, after, elsewhere } = chooseWords(cues, { time, kind: 'minute' });
    const numbers = [...before.matchAll(/filler(\d+)/g)].map((m) => Number(m[1]) * 8);
    assert.ok(numbers.length && numbers.at(-1) <= time);
    assert.ok(time - numbers[0] >= Math.min(60, time) && time - numbers[0] <= 90, `${time} ${numbers[0]}`);
    assert.equal(after + elsewhere, '');
  }
  assert.equal(chooseWords(cues, { time: 0, kind: 'minute' }).before.includes('filler1 '), false);
});

test('what was said elsewhere is found, and goes once', () => {
  const said = say(50, 'the pigeonhole principle needs more pigeons');
  const { elsewhere } = chooseWords(said, { time: 1600, text: 'What was the pigeonhole principle?' });
  assert.match(elsewhere, /^\[6:\d\d\].*pigeonhole/);
  assert.equal(elsewhere.split('\n').length, 1);
  const recent = chooseWords(say(195, 'the pigeonhole principle'), { time: 1600, text: 'pigeonhole?' });
  assert.match(recent.before, /pigeonhole/);
  assert.equal(recent.elsewhere, '');
  assert.match(chooseWords(said, { time: 1600, text: 'But why?', earlier: 'What about pigeonholes?' }).elsewhere, /pigeonhole/);
});

test('a question about the whole lecture gets some of all of it', () => {
  const words = chooseWords(cues, { time: 3500, text: 'Summarise the lecture so far' });
  const times = words.elsewhere.split('\n').map((l) => Number(/filler(\d+)/.exec(l)[1]));
  assert.ok(times[0] < 20 && times.at(-1) > 380 && times.length > 15);
  assert.ok(size(words) <= 9000);
});

test('it never goes over its room, however fast they talk or much is typed', () => {
  const fast = cues.map((c) => ({ ...c, text: 'induction '.repeat(40) }));
  assert.ok(size(chooseWords(fast, { time: 1600, text: 'induction' })) <= 9000);
  const long = chooseWords(fast, { time: 1600, text: 'induction '.repeat(900) });
  assert.ok(size(long) <= 3000);
  // What was said last is what stays.
  assert.match(long.before, /\[26:\d\d\]/);
});

test('no transcript is no words', () => {
  for (const none of [null, undefined, []]) assert.deepEqual(chooseWords(none, { time: 5 }), { before: '', after: '', elsewhere: '' });
});

test('the conversation is cut to fit, and starts with the student', () => {
  const turns = [['user', 10], ['model', 100], ['user', 10], ['model', 3000], ['user', 10], ['model', 900], ['user', 10]].map(([role, n]) => ({ role, text: 'x'.repeat(n) }));
  assert.equal(startOf(turns), 4);
  assert.equal(startOf(turns, 1e6), 0);
  assert.equal(startOf([{ role: 'user', text: 'x'.repeat(MOST_CHAT * 2) }]), 0);
});
