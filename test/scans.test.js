// Made-up printed pages, as the two readers really saw them: Apple's on a Mac and the free model. The pages themselves
// are beside read.json, crooked and grainy like a scan.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { asMarkdown, layOut, lineUp, pieces } from '../app/js/scans.js';
import { createReader } from '../app/js/setup/reader.js';
import { cropLines } from '../app/js/setup/crop.js';
import { findQuestions, isSlides, sections } from '../app/js/setup/mac/reading.js';
import { asRead } from '../app/js/setup/mac/writing.js';
import { createChecked, quizKey } from '../app/js/checked.js';
import { inkOnPaper } from '../app/js/setup/lines.js';
import { lasting } from '../app/js/setup/mac/talk.js';

const require = createRequire(import.meta.url);
const { makePdf } = require('../app/main/paper.cjs');
const { createBackground } = require('../app/main/background.cjs');
const PAGES = JSON.parse(fs.readFileSync(new URL('pages/read.json', import.meta.url), 'utf8'));
const SIZE = { sheet: [595, 842], book: [1191, 842] };
const read = (name) => { const [width, height] = SIZE[name]; const quick = layOut(PAGES[name].lines, width, height); return { quick, page: { n: 1, width, height, lines: lineUp(quick.lines, PAGES[name].markdown).lines } }; };

test('a scanned sheet gets its places from one reader and its formulas from the other', () => {
  const { quick, page } = read('sheet');
  assert.equal(page.lines.length, quick.lines.length);
  const found = findQuestions([page]);
  assert.deepEqual(found.map((q) => q.number), ['1', '2', '3', '4', '5']);
  const text = (q) => asRead(q.lines.map((i) => page.lines[i - 1].text));
  assert.equal(text(found[0]), '1. A farmer plants $n$ rows of apple trees, with $k$ trees in the $k$th row. Show that the number of trees is $\\frac{n(n+1)}{2}$.');
  assert.equal(text(found[1]), '2. Let $T(n) = 2T(n/2) + n$ with $T(1) = 1$.\n\n(a) Work out $T(2)$, $T(4)$ and $T(8)$.\n\n(b) Prove that $T(n) = n \\log_2 n + n$ whenever $n$ is a power of two.');
  assert.match(text(found[2]), /The matrix \$A = \\begin\{pmatrix\}.*\$ acts on the plane/);
  assert.match(text(found[4]), /Evaluate \$\\int_0\^1 x\^2.*\\sum_/);
});

test('an open book is read one page after the other, and cut apart', async () => {
  const { quick, page } = read('book');
  assert.ok(Math.abs(quick.split - 595) < 20);
  assert.equal(isSlides([page]), false);
  const found = findQuestions([page]);
  assert.deepEqual(found.map((q) => q.number), ['1', '2', '3', '4', '5']);
  assert.deepEqual(sections([page]).map((s) => s.headings.map((h) => h.text)), [['4.2 Storing apples in a heap'], ['Adding an apple', 'Removing the heaviest apple'], ['Exercises']]);
  const lines = found[1].lines.map((i) => ({ ...page.lines[i - 1], page: 1 }));
  const [cut] = await cropLines({ file: 'x', lines, page: async () => page });
  assert.ok(cut.rect[0] >= quick.split - 10 && cut.rect[3] < 230, String(cut.rect));
});

test('when the readers disagree, the one that can’t make things up is believed', () => {
  const { quick } = read('sheet');
  for (const other of ['', 'A page about something else, with many words that are nowhere on the real page.', `${PAGES.sheet.markdown}\n\n${'And then the model went on and on about other things nobody printed. '.repeat(12)}`]) {
    const got = lineUp(quick.lines, other);
    assert.ok(got.agreed < 0.8);
    assert.deepEqual(got.lines, quick.lines);
  }
  assert.deepEqual(pieces('| a | $x | y$ |\n| --- | --- |').map((p) => p.w).slice(0, 1), ['a']);
});

test('each scanned page is read once, kept beside its file, and read for its formulas when asked', async () => {
  const kept = [];
  let looked = 0;
  let asked = 0;
  const reader = createReader({
    pdf: { isScan: async (_f, n) => n !== 2, count: async () => 3, size: async () => ({ width: 595, height: 842 }), picture: async () => 'QUJD', forget() {} },
    read: async () => { looked += 1; return { ok: true, lines: looked === 2 ? [] : PAGES.sheet.lines }; },
    disk: { get: async () => null, keep: async (code, file, pages, markdown) => { kept.push([code, file, Object.keys(pages), markdown]); } },
  });
  assert.equal(await reader.all('M1/files/Chapter 4.pdf'), 2);
  assert.equal(await reader.quick('M1/files/Chapter 4.pdf', 2), null);
  assert.deepEqual([looked, kept.at(-1)[2]], [2, ['1', '3']]);
  const ask = async () => { asked += 1; return { ok: true, text: `\`\`\`markdown\n${PAGES.sheet.markdown}\n\`\`\`` }; };
  const page = await reader.careful('M1/files/Chapter 4.pdf', 1, { ask });
  assert.ok(page.careful && !page.doubt && page.lines[2].text.includes('$n$ rows'));
  await reader.careful('M1/files/Chapter 4.pdf', 1, { ask });
  // A blank page needs no second look.
  await reader.careful('M1/files/Chapter 4.pdf', 3, { ask });
  assert.equal(asked, 1);
  assert.ok(kept.at(-1)[3].startsWith('# Chapter 4\n\n<!-- page 1 -->\n\n# Orchard Counting'));
  await assert.rejects(createReader({ pdf: { isScan: async () => true, size: async () => ({ width: 595, height: 842 }), picture: async () => 'QUJD', forget() {} }, read: async () => ({ ok: true, lines: PAGES.sheet.lines }), disk: { get: async () => null, keep: async () => {} } })
    .careful('M1/files/a.pdf', 1, { ask: async () => ({ ok: false, why: 'stopped' }) }), (e) => e.why === 'stopped');
  assert.equal(asMarkdown('A', { 2: { lines: [{ text: 'two' }] } }), '# A\n\n<!-- page 2 -->\n\ntwo\n');
});

test('scanned pictures become a PDF with a page for each', async () => {
  const pictures = ['sheet', 'book'].map((n) => fs.readFileSync(new URL(`pages/${n}.jpg`, import.meta.url)));
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(makePdf(pictures)), verbosity: 0 }).promise;
  assert.equal(doc.numPages, 2);
  const [one, two] = [(await doc.getPage(1)).view, (await doc.getPage(2)).view];
  assert.ok(one[3] === 842 && one[2] < 600 && two[2] === 842 && two[3] < 600);
  assert.throws(() => makePdf([Buffer.from('not a picture')]));
});

test('the student’s own question goes ahead of slow work, which then carries on', async () => {
  const log = [];
  let end = null;
  const engine = {
    async ask(id, body, onText) { log.push(`${id} ${body}`); if (id !== 'setup') return { ok: true }; const got = await new Promise((r) => { end = r; }); if (got.ok) onText('done'); return got; },
    stop(id) { log.push(`stop ${id}`); end?.({ ok: false, why: 'stopped' }); },
  };
  const background = createBackground(engine);
  const slow = background.ask('check');
  await new Promise((r) => { setTimeout(r); });
  await background.first.ask('page:1', 'hint');
  await new Promise((r) => { setTimeout(r); });
  end({ ok: true });
  assert.deepEqual(await slow, { ok: true, text: 'done' });
  assert.deepEqual(log, ['setup check', 'stop setup', 'page:1 hint', 'setup check']);
  const other = background.ask('check');
  await new Promise((r) => { setTimeout(r); });
  background.stop();
  assert.equal((await other).why, 'stopped');
});

test('someone who answered a question that turned out wrong is told once', () => {
  const data = {};
  const checked = createChecked({ get: (k) => data[k], set: (k, v) => { data[k] = v; } });
  const [mod, sub] = [{ code: 'M1' }, { id: 't01-01' }];
  const key = quizKey(mod, sub);
  checked.saw(key, 'What is 2?');
  checked.settle({ code: 'M1', kind: 'quiz', sub, gone: ['What is 2?', 'What is 3?'] });
  assert.deepEqual(checked.wrong(key), ['What is 2?']);
  checked.told(key);
  assert.deepEqual([checked.wrong(key), data.checked], [[], { seen: {}, wrong: {} }]);
});

test('replies wait somewhere that outlives Noodle closing', () => {
  const map = new Map([['mine', 'x']]);
  const storage = { get length() { return map.size; }, key: (i) => [...map.keys()][i], getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: (k) => map.delete(k) };
  const kept = lasting('setup', storage);
  kept.set('a', { ok: true });
  assert.deepEqual([kept.get('a'), kept.get('b')], [{ ok: true }, undefined]);
  kept.clear();
  assert.deepEqual([...map.keys()], ['mine']);
});

test('a cut from a scan stops between the lines, and grey paper is not ink', async () => {
  const width = 60; const height = 50;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) data.fill(150 + x + ((x * 7 + y * 13) % 9), (y * width + x) * 4, (y * width + x) * 4 + 4);
  assert.equal(inkOnPaper({ data, width, height }), null);
  for (const [x, y] of [[50, 3], ...[...Array(20)].flatMap((_, i) => [[10 + i, 20], [10 + i, 21]])]) data.fill(40, (y * width + x) * 4, (y * width + x) * 4 + 3);
  assert.deepEqual(inkOnPaper({ data, width, height }), [10, 20, 30, 22]);
  const { page } = read('book');
  const second = findQuestions([page])[1];
  const lines = second.lines.map((i) => ({ ...page.lines[i - 1], page: 1 }));
  const ink = async (_f, _n, area) => area;
  const [cut] = await cropLines({ file: 'x', lines, ink, page: async () => ({ ...page, scan: true }) });
  const [above, below] = [page.lines[second.lines[0] - 2].rect, page.lines[second.lines.at(-1)].rect];
  assert.ok(cut.rect[1] >= (above[1] + above[3]) / 2 && cut.rect[3] <= (below[1] + below[3]) / 2, `${cut.rect} ${above} ${below}`);
});
