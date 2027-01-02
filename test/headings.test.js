import test from 'node:test';
import assert from 'node:assert/strict';
import { headings } from '../app/js/setup/mac/reading.js';

const line = (text, y, more) => ({ text, rect: [70, y, 300, y + 12], size: 10, ...more });
const pages = (rows) => rows.map((lines, k) => ({ n: k + 1, width: 595, height: 842, lines: lines.map(([text, more], i) => line(text, 100 + i * 60, more)) }));
const WORDS = 'The kettle stands on the plate until the water in it is hot enough for tea.';

test('bold words as big as the text are headings when there are no bigger ones', () => {
  const found = headings(pages([[['What a kettle is', { bold: true }], [WORDS]], [['How heat moves', { bold: true }], [WORDS]]]));
  assert.deepEqual(found.map((h) => h.text), ['What a kettle is', 'How heat moves']);
  assert.ok(found.every((h) => !('big' in h)));
});

test('with bigger headings, bold words without a number are only examples, and bold code is never one', () => {
  const big = { bold: true, size: 14 };
  const found = headings(pages([[['1 Kettles', big], [WORDS], ['Example 1', { bold: true }]], [['2 Teapots', big], ['end if', { bold: true, code: 'end if' }], ['7 end', { bold: true }], ['Example 2', { bold: true }], [WORDS]]]));
  assert.deepEqual(found.map((h) => h.text), ['1 Kettles', '2 Teapots']);
});
