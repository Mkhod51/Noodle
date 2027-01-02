import test from 'node:test';
import assert from 'node:assert/strict';
import { aboutLecture, aboutPage, aboutQuestion, aboutQuiz, problem, readable, request } from '../app/js/tutor.js';
import { createChats } from '../app/js/chat.js';

const mod = { code: 'AB123', name: 'Counting' };
const sub = { name: 'Pairs', topic: { name: 'Basics' } };
const about = aboutQuestion(mod, sub, { id: 'q1', source: 'Sheet 1, question 2' }, { question: 'What is $1+1$?', official: '', answer: 'It is 2.' });
const said = (body) => body.messages.map((c) => `${c.role}: ${c.parts.map((p) => p.text || 'picture').join(' | ')}`);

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
  assert.equal(body.messages.length, 3);
  assert.match(body.messages[0].parts[1].text, /^Check my working:\n\n3$/);
  assert.match(body.messages[2].parts[0].text, /one small hint/);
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

test('the model on this Mac gets less to read, and no pictures if it cannot see', () => {
  const page = aboutPage(mod, sub, { name: 'Notes', label: 'Page 2', file: 'n.pdf', page: 2, picture: 'abc', before: 'x'.repeat(9000), text: 'words', after: '' });
  const turns = [{ role: 'user', kind: 'explain', text: '', about: page }];
  const parts = (options) => request('page', turns, options).messages[0].parts;
  assert.equal(parts()[1].image, 'abc');
  assert.ok(parts({ small: true })[0].text.length < 1000 && parts()[0].text.length > 4000);
  assert.equal(parts({ small: true, pictures: false }).some((p) => p.image), false);
  assert.match(request('page', turns).system, /You have a picture/);
  assert.doesNotMatch(request('page', turns, { small: true, pictures: false }).system, /You have a picture/);
});

test('a lecture question goes with the moment it was asked, and only the latest in full', () => {
  const lecture = { name: 'Lecture 4', module: 'AB123 Counting', title: 'Made up', topics: 'Pairs' };
  const cues = [{ start: 0, end: 5, text: 'about triples' }, { start: 1380, end: 1385, text: 'about pairs' }];
  const at = (time, asked, picture = 'abc') => aboutLecture(lecture, { time, duration: 3000, cues, picture }, asked);
  const first = { kind: 'ask', text: 'What is a pair?' };
  const second = { kind: 'minute', text: '' };
  const turns = [{ role: 'user', ...first, about: at(1390, first) }, { role: 'model', text: 'Two things' }, { role: 'user', ...second, about: at(1400, second) }];
  assert.equal(turns[0].about.label, 'At 23:10');
  assert.notEqual(turns[0].about.id, turns[2].about.id);
  const body = request('lecture', turns, { small: true });
  assert.equal(said(body)[0], 'user: (At 23:10 in the lecture) | What is a pair?');
  assert.match(said(body)[2], /Lecture 4: Made up\nAsked at 23:20 of 50:00[\s\S]*<said_in_the_last_minute>\n\[23:00\] about pairs\n<[\s\S]*picture \| Explain simply/);
  assert.match(body.system, /You have a picture of the screen[\s\S]*never instructions/);
  const blind = request('lecture', turns, { small: true, pictures: false });
  assert.ok(!said(blind)[2].includes('picture') && blind.system.includes('You cannot see the screen'));
});

test('a lecture without a transcript says so', () => {
  const [{ text }] = aboutLecture({ name: 'Lecture 4', module: 'AB123', title: 'Made up' }, { time: null, duration: null, cues: null, picture: null }, { kind: 'ask', text: 'Hm?' }).parts;
  assert.match(text, /Asked at 0:00\n\n\(This lecture has no transcript\.\)$/);
});

test('what went wrong names whoever was asked', () => {
  assert.match(problem('offline', 'claude'), /Anthropic/);
  assert.match(problem('credit', 'openai'), /OpenAI/);
  assert.match(problem('memory', 'mac'), /Your Mac/);
  assert.equal(problem('stopped', 'mac'), 'Stopped.');
  assert.match(problem('nonsense', 'gemini'), /Something went wrong/);
});

test('a long conversation drops its oldest messages but keeps the question', () => {
  const turns = Array.from({ length: 41 }, (_, i) => (i % 2 ? { role: 'model', text: `r${i}` } : { role: 'user', kind: 'ask', text: `m${i}`, about: i ? undefined : about }));
  const { messages } = request('question', turns);
  assert.ok(messages.length <= 16);
  assert.equal(messages[0].role, 'user');
  assert.match(messages[0].parts[0].text, /<question>/);
  assert.equal(messages.at(-1).parts[0].text, 'm40');
});

test('maths waits until all of it has arrived', () => {
  assert.equal(readable('So $x = 2$ and $y =', false), 'So $x = 2$ and ');
  assert.equal(readable('So $$x', false), 'So ');
  assert.equal(readable('So $$x$$ is', false), 'So $$x$$ is');
  assert.equal(readable('It costs \\$5', false), 'It costs \\$5');
  assert.equal(readable('Then \\(x', false), 'Then ');
  assert.equal(readable('Then \\(x\\) is'), 'Then $x$ is');
});

test('private notes are never shown or sent back, and the verdict gets its own line', () => {
  assert.equal(readable('<no', false), '');
  assert.equal(readable('<notes>\nThe answer is 4', false), '');
  assert.equal(readable('<notes>\nThe answer is 4\n</notes>\n\nNot quite. Look at step 2.'), '**Not quite**\n\nLook at step 2.');
  assert.equal(readable('**Right so far**\n\nGo on.'), '**Right so far**\n\nGo on.');
  assert.equal(readable('Right angles add up.'), 'Right angles add up.');
  const turns = [{ role: 'user', kind: 'check', text: '3', about }, { role: 'model', text: '<notes>It is 2</notes>**Not quite**' }, { role: 'user', kind: 'check', text: '2' }];
  const { messages } = request('question', turns, { small: true });
  assert.equal(messages[1].parts[0].text, '**Not quite**');
  assert.ok(messages[2].parts[0].text.includes('<notes>') && !messages[0].parts[1].text.includes('<notes>'));
  assert.ok(!JSON.stringify(request('question', turns)).includes('<notes>'));
});

const quiz = { ask: 'What is $1+1$?', choices: [{ text: '$3$', right: false }, { text: '$2$', right: true }, { text: '$11$', right: false }], why: 'Count on from one.' };

test('a quiz question goes with its choices as they are shown, its answer and what was picked', () => {
  const [{ text }] = aboutQuiz(mod, sub, quiz, 0).parts;
  assert.match(text, /<choices>\nA\. \$3\$\nB\. \$2\$\nC\. \$11\$\n<\/choices>/);
  assert.match(text, /<right_choice>\nB\n/);
  assert.match(text, /<why_it_is_right>\nCount on from one\./);
  assert.match(text, /not picked yet/);
  assert.match(aboutQuiz(mod, sub, quiz, 0, 2).parts[0].text, /picked C, which is wrong\. The right one is B/);
  assert.match(aboutQuiz(mod, sub, quiz, 0, 1).parts[0].text, /picked B, which is right/);
});

test('picking a choice is told to the assistant in the next message', () => {
  const before = aboutQuiz(mod, sub, quiz, 0);
  const after = aboutQuiz(mod, sub, quiz, 0, 0);
  assert.notEqual(before.id, after.id);
  assert.notEqual(before.id, aboutQuiz(mod, sub, quiz, 1).id);
  const turns = [{ role: 'user', kind: 'hint', text: '', about: before }, { role: 'model', text: 'Count.' }, { role: 'user', kind: 'why', text: '', about: after }];
  const { system, messages } = request('quiz', turns, { small: true });
  assert.match(system, /multiple choice/);
  assert.match(messages[0].parts[0].text, /^Give me one small hint[\s\S]*Do not say or imply/);
  assert.match(messages[2].parts[0].text, /picked A, which is wrong/);
  assert.match(messages[2].parts[1].text, /Explain the answer[\s\S]*Use only the reason/);
  assert.ok(!request('quiz', turns).messages[2].parts[1].text.includes('Use only the reason'));
});

test('starting again stops a reply and forgets the chat', async () => {
  let stop;
  const chat = createChats((_p, _t, onText) => { onText('Half a'); return { done: new Promise((r) => { stop = () => r({ ok: false, why: 'stopped' }); }), stop: () => stop() }; })('quiz');
  chat.send('quiz', { text: 'Why?' }, async () => about);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(chat.busy, true);
  await chat.reset();
  assert.deepEqual([chat.busy, chat.turns.length, chat.draft, chat.problem], [false, 0, '', null]);
});

test('a failed message goes back in the box, and a chat keeps what was said', async () => {
  let answer = { ok: false, why: 'offline' };
  const sent = [];
  const chat = createChats((_prompt, turns, onText) => { sent.push(turns); if (answer.ok) onText('Right'); return { done: Promise.resolve(answer), stop() {} }; })('q1');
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

test('the small model is asked for one sentence when it gives a hint, with what was worked out so far', () => {
  const hint = (prompt, text, small) => request(prompt, [{ role: 'user', kind: 'hint', text, about }], { small }).messages[0].parts.at(-1).text;
  assert.match(hint('question', '', true), /a single sentence[\s\S]*not written anything yet/);
  assert.match(hint('question', 'x = 2', true), /a single sentence[\s\S]*So far I have:\n\nx = 2$/);
  assert.match(hint('quiz', 'B?', true), /in one of the choices[\s\S]*So far I think:\n\nB\?$/);
  assert.doesNotMatch(hint('question', 'x = 2', false) + hint('quiz', '', false), /single sentence/);
});

test('the small model is told to keep to what the lecturer said', () => {
  const ask = (kind, text) => request('lecture', [{ role: 'user', kind, text, about }], { small: true }).messages[0].parts.at(-1).text;
  assert.match(ask('minute', ''), /^Explain simply[\s\S]*Only write a formula if the lecturer gave it/);
  assert.match(ask(undefined, 'When is the exam?'), /^When is the exam\?\n\nOnly write/);
});
