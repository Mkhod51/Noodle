import test from 'node:test';
import assert from 'node:assert/strict';
import { aboutPage, aboutQuestion, readable, request } from '../app/js/tutor.js';
import { createChats } from '../app/js/chat.js';

const mod = { code: 'AB123', name: 'Counting' };
const sub = { name: 'Pairs', topic: { name: 'Basics' } };
const about = aboutQuestion(mod, sub, { id: 'q1', source: 'Sheet 1, question 2' }, { question: 'What is $1+1$?', official: '', answer: 'It is 2.' });
const said = (body) => body.contents.map((c) => `${c.role}: ${c.parts.map((p) => p.text || 'picture').join(' | ')}`);

test('a question goes with its answer and where it is from', () => {
  const [{ text }] = about.parts;
  assert.match(text, /AB123 Counting[\s\S]*Basics, Pairs[\s\S]*Sheet 1, question 2/);
  assert.match(text, /<question>\nWhat is \$1\+1\$\?\n<\/question>/);
  assert.match(text, /<written_answer>/);
  assert.doesNotMatch(text, /official_answer/);
});

test('the question is sent once, and buttons become instructions', () => {
  const body = request('question', [
    { role: 'user', kind: 'check', text: '3', about }, { role: 'model', text: 'Not quite' }, { role: 'user', kind: 'hint', text: '' },
  ]);
  assert.equal(body.store, false);
  assert.equal(body.contents.length, 3);
  assert.match(body.contents[0].parts[1].text, /^Check my working:\n\n3$/);
  assert.match(body.contents[2].parts[0].text, /one small hint/);
  assert.equal(JSON.stringify(body).split('It is 2.').length, 2);
});

test('only the latest page is sent in full', () => {
  const page = (n) => aboutPage(mod, sub, { name: 'Notes', label: `Page ${n}`, file: 'n.pdf', page: n, picture: 'abc', before: '', text: `words ${n}`, after: '' });
  const body = request('page', [
    { role: 'user', kind: 'explain', text: '', about: page(1) }, { role: 'model', text: 'One' }, { role: 'user', kind: 'ask', text: 'And here?', about: page(2) },
  ]);
  assert.deepEqual(said(body)[0], 'user: (Reading page 1) | Explain this page simply.');
  assert.match(said(body)[2], /words 2[\s\S]*picture \| And here\?$/);
});

test('a long conversation drops its oldest messages but keeps the question', () => {
  const turns = Array.from({ length: 41 }, (_, i) => (i % 2 ? { role: 'model', text: `r${i}` } : { role: 'user', kind: 'ask', text: `m${i}`, about: i ? undefined : about }));
  const { contents } = request('question', turns);
  assert.ok(contents.length <= 16);
  assert.equal(contents[0].role, 'user');
  assert.match(contents[0].parts[0].text, /<question>/);
  assert.equal(contents.at(-1).parts[0].text, 'm40');
});

test('maths waits until all of it has arrived', () => {
  assert.equal(readable('So $x = 2$ and $y =', false), 'So $x = 2$ and ');
  assert.equal(readable('So $$x', false), 'So ');
  assert.equal(readable('So $$x$$ is', false), 'So $$x$$ is');
  assert.equal(readable('It costs \\$5', false), 'It costs \\$5');
  assert.equal(readable('Then \\(x', false), 'Then ');
  assert.equal(readable('Then \\(x\\) is'), 'Then $x$ is');
});

test('a failed message goes back in the box, and a chat keeps what was said', async () => {
  let answer = { ok: false, why: 'offline' };
  const sent = [];
  const chat = createChats((body, onText) => { sent.push(body); if (answer.ok) onText('Right'); return { done: Promise.resolve(answer), stop() {} }; })('q1');
  await chat.send('question', { kind: 'check', text: '2' }, async () => about);
  assert.deepEqual([chat.turns.length, chat.draft, chat.problem], [0, '2', 'offline']);
  answer = { ok: true };
  await chat.send('question', chat.failed, async () => about);
  await chat.send('question', { text: 'Why?' }, async () => about);
  assert.deepEqual(chat.turns.map((t) => t.text), ['2', 'Right', 'Why?', 'Right']);
  assert.equal(chat.turns[2].about, undefined);
  assert.equal(sent.length, 3);
  chat.clear();
  assert.equal(chat.turns.length, 0);
});
