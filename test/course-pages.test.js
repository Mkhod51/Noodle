import assert from 'node:assert/strict';
import { test } from 'node:test';
import { courseOn, nearest, notesOn, oddYear, plainly, quotesPages, stretches, telling, wordy } from '../app/js/setup/mac/course.js';
import * as w from '../app/js/setup/mac/writing.js';

test('a question of words is told from a sum, a proof or code', () => {
  for (const t of ['What do the two letters disagree on?', 'Why did wages rise between 1349 and 1351?', 'Which explanation did the doctors give in 1348?']) assert.ok(wordy(t), t);
  for (const t of ['What is $2^3$?', 'Work out 3 × 4.', 'Prove that every tree has a leaf.', 'What does `f(3)` give?', 'Solve x = 3y for y.']) assert.ok(!wordy(t), t);
});

test('a question gets its own pages, and the paragraphs of others that have its rarer words', () => {
  const page = (...lines) => lines.map((l) => `${l} `.repeat(8)).join('\n');
  const own = [page('The harbour was built in stone.', 'The harbour tax paid for bridges.')];
  const others = [page('Wool was sold at the fair.', 'The wool tax was low.', 'Sheep grazed by the river.', 'Lambs came in spring.'), page('The miller complained of his broken wheel.', 'Flour cost more that year.')];
  const got = nearest(own, 'Write notes on (a) the harbour (b) the miller', others, 1200);
  assert.ok(got.startsWith('The harbour was built') && got.includes('The miller complained') && !got.includes('Lambs'), got);
  assert.equal(nearest(['One.', '', 'Two.'], 'Anything?'), 'One.\n\nTwo.');
  assert.equal(nearest(['long '.repeat(900)], 'x', [], 1000).length, 1000);
  const many = Array.from({ length: 9 }, (_, i) => page(`Nothing much happened in year ${i}.`, i === 6 ? 'Then the tower fell.' : 'It rained.'));
  assert.ok(nearest(many, 'Why did the tower fall, or when it fell?', [], 900).includes('the tower fell'));
});

test('each page is looked at once, and the others only for a question on a sheet', async () => {
  const sub = { notes: [{ file: 'a.pdf', pages: [1, 2] }] };
  const mod = { topics: [{ subtopics: [sub, { notes: [{ file: 'a.pdf', pages: [2, 3] }] }] }, { basic: 'b.pdf', subtopics: [{ notes: [{ file: 'b.pdf', pages: [1, 9] }] }] }] };
  const asked = [];
  const pagesOn = async (list) => { asked.push(list.map((n) => `${n.file} ${n.pages.join('-')}`).join()); return list.map(() => 'The mill burned.'); };
  await courseOn('When did the mill burn?', sub, pagesOn, mod);
  await courseOn('When did the mill burn?', sub, pagesOn);
  assert.equal(await courseOn('What is $3 + 4$?', sub, pagesOn, mod), '');
  assert.match(await notesOn('What is $3 + 4$?', sub, async () => ['Adding is counting on.']), /counting on/);
  assert.equal(await notesOn('When did the mill burn?', sub, async () => ['Adding is counting on.']), '');
  assert.deepEqual(asked, ['a.pdf 1-2', 'a.pdf 3-3', 'a.pdf 1-2']);
});

test('a question to tell about is known from one to work out', () => {
  for (const t of ['Question 3 Why did wages rise after 1350 in spite of the law? [10]', 'Write short notes on (a) the mill (b) the famine of 1315 to 1317', '2. What do Sources 1 and 2 agree on?', 'State the law of the 14th century on wool.']) assert.ok(telling(t), t);
  for (const t of ['Exercise 2.1 Pipes ab, bc and ac carry 5, 3 and 2. What is the most that can flow?', 'In the same network, what happens if the pipe ab carries 0?', 'Find the shortest way to the mill.', 'How many trees are there?']) assert.ok(!telling(t), t);
});

test('a year that is nowhere in the pages is noticed', () => {
  const from = 'The mill burned in 1349.';
  assert.deepEqual(['It burned in 1349.', 'It burned in 1348.', 'It cost 1,348 coins, or 1348.5.', 'About 2400 of them.'].map((t) => oddYear(t, from)), [false, true, false, false]);
});

test('where an answer has something from is left out of it', () => {
  assert.equal(plainly('As noted in the course material, it came first to ports. The text explicitly states that wages rose, and the text notes that prices did too.\n\nAccording to the provided text, the miller left.'),
    'It came first to ports. Wages rose, and prices did too.\n\nThe miller left.');
  assert.equal(plainly('According to Definition 3.1.1, a flow is kept at every corner.'), 'A flow is kept at every corner.');
  const kept = 'The chronicle states that the gates were shut. According to Source B, mills stood still.';
  assert.equal(plainly(kept), kept);
});

test('an answer that talks about the pages it was given is noticed', () => {
  for (const t of ['Based on the provided text, wages rose.', 'The text states that labour was scarce.', 'The course explains that ports came first.', 'Note that the text links it to trade.', 'As described in the course summary, they walked.']) assert.ok(quotesPages(t), t);
  for (const t of ['The chronicle says the gates were shut.', 'Of course, prices explain little.', 'He tore the pages out over the course of a year.']) assert.ok(!quotesPages(t), t);
});

test('the pages come before the question, and only when there are some', () => {
  const q = { ask: 'Who built the harbour?', right: 'The town', wrong: ['The king', 'The miller', 'Nobody'], why: 'The town did.' };
  const text = (body) => body.messages[0].parts[0].text;
  assert.match(text(w.askCheck(q, 1, 'The town built it.')), /^PAGES\nThe town built it\.\n\nQUESTION\nWho built/);
  assert.match(text(w.askCheck(q, 1)), /^Who built/);
  assert.match(text(w.askWhy(q, 'The town built it.')), /^PAGES\n/);
  assert.match(text(w.askAnswer({ question: 'Who built it?', pages: 'The town built it.' })), /^FACTS TO GO BY\nThe town/);
  assert.match(text(w.askAnswer({ question: 'Who built it?' })), /^QUESTION/);
  assert.match(text(w.askAnswer({ question: 'What is $2 + 2$?', notes: 'Four is two twos.' })), /^FROM THE LECTURE NOTES[^\n]*\nFour/);
  const long = w.askAnswer({ question: 'What is $2 + 2$?', think: true });
  assert.ok(long.think && long.most > 5000 && long.kind === 'think');
});

test('a quiz on long pages is written from their start, middle and end, and another one from elsewhere', () => {
  const long = Array.from({ length: 300 }, (_, i) => `Line ${i} says a little about the mill.`).join('\n');
  const has = (text) => [...text.matchAll(/Line (\d+)/g)].map((m) => Number(m[1]));
  const first = stretches(long, 3000);
  assert.ok(first.length <= 3100 && first.length > 2000, String(first.length));
  const seen = has(first);
  assert.ok(seen[0] === 0 && seen.some((n) => n > 95 && n < 130) && seen.at(-1) > 195);
  assert.equal(first.split('…').length, 3);
  assert.ok(has(stretches(long, 3000, 1)).filter((n) => seen.includes(n)).length < 20);
  assert.equal(stretches('Short.'), 'Short.');
  const code = `${'words\n'.repeat(60)}\`\`\`\n${'x = 1\n'.repeat(80)}\`\`\`\n${'words\n'.repeat(600)}`;
  assert.equal((stretches(code, 3000).match(/```/g) || []).length % 2, 0);
});
