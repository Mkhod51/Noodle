// Reads made-up printed pages, made crooked and grainy like a scan, with the real helper. Needs a Mac: build it with
// node scripts/build-scan.js, set NOODLE_SCAN to build/scan, and run node --test test/mac-only/*.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const read = (name) => JSON.parse(execFileSync(process.env.NOODLE_SCAN, ['read'], { input: fs.readFileSync(new URL(`../pages/${name}.jpg`, import.meta.url)) })).lines;

test('reads a printed sheet, with where each line is', () => {
  const lines = read('sheet');
  console.log(JSON.stringify(lines));
  const starts = lines.filter((l) => /^\d\.\s/.test(l.text));
  assert.deepEqual(starts.map((l) => l.text[0]), ['1', '2', '3', '4', '5']);
  for (const l of lines) assert.ok(l.at[0] < l.at[2] && l.at[1] < l.at[3] && l.at.every((n) => n >= 0 && n <= 1), l.text);
});

test('reads an open book', () => {
  const lines = read('book');
  console.log(JSON.stringify(lines));
  const find = (text) => lines.find((l) => l.text.includes(text));
  assert.ok(find('Storing apples in a heap').at[2] < 0.5);
  assert.ok(find('Removing the heaviest apple').at[0] > 0.5);
});
