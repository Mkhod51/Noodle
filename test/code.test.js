import test from 'node:test';
import assert from 'node:assert/strict';
import { toLines } from '../app/js/setup/lines.js';
import { keepsCode, mendMinus, mendUnderscores, noCode, saying, withCode, withoutCode } from '../app/js/setup/code.js';
import { mathsProblems } from '../app/js/markdown.js';
import { bare } from '../app/js/setup/mac/writing.js';

// A page of [x, text] lines, with code when x is a list: [where the margin's number is, its number, where the code starts].
const WIDE = 6;
function page(rows) {
  const items = [];
  rows.forEach(([x, text, number], k) => {
    const put = (str, at, mono) => items.push({ str, width: str.length * WIDE, transform: [10, 0, 0, 10, at, 700 - k * 14], mono: mono && 'mono' });
    if (number !== undefined) put(String(number), 40, false);
    // Each word is a scrap of its own, as LaTeX writes it.
    if (typeof x === 'string') { let at = 60; for (const [word] of x.matchAll(/\S+|\s+/g)) { if (word.trim()) put(word, at, true); at += word.length * WIDE; } } else if (text) put(text, x, false);
    items.push({ str: '', hasEOL: true });
  });
  return toLines(items, (x, y) => [x, 800 - y]);
}

test('program code keeps its indents and empty lines, without the numbers in the margin', () => {
  const lines = page([[40, '1. What does this print?'], ['def brew(n):', '', 1], ['    for i in range(n):', '', 2], ['        pour(i)', '', 3], ['', '', 4], ['    return n', '', 5], [40, 'Say why it stops.']]);
  const { lines: left, blocks } = withoutCode(lines);
  assert.deepEqual(left.map((l) => l.text), ['1. What does this print?', '[CODE 1]', 'Say why it stops.']);
  assert.deepEqual(blocks, ['def brew(n):\n    for i in range(n):\n        pour(i)\n\n    return n']);
  assert.equal(saying(lines[2]), '    for i in range(n):');
});

test('words in letters of one width are still words, and one line of code isn’t taken out', () => {
  const prose = page([['The kettle is on the stove and'], ['it will boil before the tea is'], ['ready so there is time to wait']]);
  assert.ok(prose.every((l) => l.code === undefined));
  assert.ok(page([[40, 'Call this:'], ['brew(2);'], [40, 'and wait.']]).every((l) => l.code === undefined));
});

test('code goes back where it was, and is never taken for maths', () => {
  const back = withCode('1. Run it.\n[CODE 1]\n\nThen \\[CODE 2\\]', ['echo $HOME\\n', 'ls']);
  assert.equal(back, '1. Run it.\n\n```\necho $HOME\\n\n```\n\nThen \n\n```\nls\n```');
  assert.deepEqual([keepsCode('[CODE 1] [CODE 2]', ['a', 'b']), keepsCode('[CODE 2]', ['a', 'b']), keepsCode('None.', [])], [true, false, true]);
  assert.deepEqual(mathsProblems(back), []);
  assert.equal(bare('```\nprintf("\\nhot");\n```'), false);
  assert.equal(noCode('Use `x = $1` twice.').includes('$'), false);
});

test('code set in ordinary letters with room around each is put back together', () => {
  const size = 10;
  const items = [];
  // Each word in the middle of as many places as it has letters, read with a space between them.
  const row = (k, indent, words, apart = true) => {
    let at = 60 + indent * 6;
    for (const word of words.split(' ')) { items.push({ str: apart ? [...word].join(' ') : word, width: word.length * 6 - 1.8, transform: [size, 0, 0, size, at + 0.9, 700 - k * 14] }); at += (word.length + 1) * 6; }
    items.push({ str: '', hasEOL: true });
  };
  row(0, 0, 'total = 0'); row(1, 0, 'for i in range(4):'); row(2, 4, 'x = 7'); row(3, 4, 'print(total)');
  const { blocks } = withoutCode(toLines(items, (x, y) => [x, 800 - y]));
  assert.deepEqual(blocks, ['total = 0\nfor i in range(4):\n    x = 7\n    print(total)']);
});

test('a minus that a PDF calls "=" is put right', () => {
  const items = [{ str: 'a = 2', fontName: 'f1' }, { str: '=', fontName: 'f2' }];
  assert.deepEqual(mendMinus(items, (f) => f === 'f2').map((i) => i.str), ['a = 2', '-']);
  // The gap that is left of a "_" is narrower than a space.
  const tt = (str, width) => ({ str, width, fontName: 'f', transform: [10, 0, 0, 10, 0, 0] });
  assert.deepEqual(mendUnderscores([tt('add up(tea)', 56.1), tt('add up(tea)', 57.75), tt('if x', 21)], () => 'AB+CMTT10').map((i) => i.str), ['add_up(tea)', 'add up(tea)', 'if x']);
  assert.deepEqual(mendMinus(items, () => false).map((i) => i.str), ['a = 2', '=']);
});

test('the margin can number only some lines', () => {
  const lines = page([[40, '1. What does this print?'], ['def brew(n):', ''], ['    for i in range(n):', ''], ['        pour(i)', '', 5], ['    wait(n)', ''], ['    return n', '']]);
  assert.deepEqual(withoutCode(lines).blocks, ['def brew(n):\n    for i in range(n):\n        pour(i)\n    wait(n)\n    return n']);
});
