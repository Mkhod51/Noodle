import test from 'node:test';
import assert from 'node:assert/strict';
import { lectureProblems } from '../scripts/check-modules.js';
import { changes, parseDate, parseLectures } from '../scripts/lib/lectures.js';

// Everything here is made up.
const link = (n) => `[Watch](https://echo360.org.uk/lesson/made-up-${n}/classroom)`;
const table = [
  '# Invented module',
  '| # | Week | Date & Time | Topic Title | Key Topics Covered | Local Notes | Lecture Video |',
  '|---|---|---|---|---|---|---|',
  `| 1 | Week 1 | Mon 5 Oct 2026, 15:00 | Counting teapots | Lids \\| spouts, $E[X\\mid A]$ | \`notes/a.pdf\`, \`Labs/b.md\` (part), \`notes/c d.pdf\` | ${link(1)} |`,
  '| — | Week 1 | Tue 6 Oct 2026 | Nothing recorded | — | — | *(No recording)* |',
  `| 2 | Week 7 | Fri 9 Oct 2026 | *(Catch-up / Q&A Session)* More $\\Omega$ teapots |  | — | ${link(2)} |`,
  '',
  '- [Another room](https://echo360.org.uk/lesson/made-up-9/classroom)',
].join('\n');

test('rows with a recording become lectures, kept as written', () => {
  assert.deepEqual(parseLectures('XX1', table), [
    { id: 'L1', number: 1, week: 1, date: '2026-10-05', time: '15:00', title: 'Counting teapots', topics: 'Lids | spouts, $E[X\\mid A]$', notes: ['XX1/notes/a.pdf', 'XX1/notes/c d.pdf'], url: 'https://echo360.org.uk/lesson/made-up-1/classroom' },
    { id: 'L2', number: 2, week: 7, date: '2026-10-09', title: 'More $\\Omega$ teapots', extra: true, notes: [], url: 'https://echo360.org.uk/lesson/made-up-2/classroom' },
  ]);
});

test('columns are found by their headings, in any order', () => {
  const other = [
    '| Lecture Video | # | Official Lecture Title | Date & Day | Week | Local Slides / Resources |',
    '|---|---|---|---|---|---|',
    `| ${link(3)} | 3 | Sorting socks | Mon 2 Nov 2026 | Week 5 | \`Slides/s.pdf\` |`,
  ].join('\n');
  const [l] = parseLectures('XX2', other);
  assert.deepEqual([l.id, l.title, l.date, l.week, l.notes, l.topics, l.time], ['L3', 'Sorting socks', '2026-11-02', 5, ['XX2/Slides/s.pdf'], undefined, undefined]);
});

test('a date it cannot read is an error, not a guess', () => {
  assert.throws(() => parseDate('Mon 30 Feb 2026'));
  assert.throws(() => parseDate('next week'));
  assert.deepEqual(parseDate('Thu 1 Oct 2026, 9:00'), { date: '2026-10-01', time: '09:00' });
});

test('replacing a list says what would change', () => {
  const [a, b] = parseLectures('XX1', table);
  assert.deepEqual(changes([a, b], [a, b]), []);
  assert.deepEqual(changes([a], [{ ...a, title: 'Kettles' }, b]), ['change L1: title "Counting teapots" -> "Kettles"', `add L2: ${b.title}`]);
  assert.deepEqual(changes([a, b], [a]), [`remove L2: ${b.title}`]);
});

test('npm run check finds what is wrong with a lectures file', () => {
  const good = parseLectures('XX1', table);
  assert.deepEqual(lectureProblems(JSON.stringify({ lectures: good }), () => true), []);
  const bad = [good[0], { ...good[0], date: '2026-13-01', url: 'http://echo360.org.uk/lesson/x' }, { ...good[1], url: 'https://example.com/lesson/x' }];
  assert.deepEqual(lectureProblems(JSON.stringify({ lectures: bad }), () => false), [
    'lecture L1: XX1/notes/a.pdf is missing', 'lecture L1: XX1/notes/c d.pdf is missing',
    'lecture L1: has an id that is missing or used twice', 'lecture L1: has a date that is not like 2026-10-05', 'lecture L1: has a url that is not an echo360.org.uk lesson',
    'lecture L1: XX1/notes/a.pdf is missing', 'lecture L1: XX1/notes/c d.pdf is missing',
    'lecture L2: has a url that is not an echo360.org.uk lesson',
  ]);
  assert.deepEqual(lectureProblems('nonsense', () => true), ['lectures.json cannot be read']);
});
