import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const { createLibrary } = createRequire(import.meta.url)('../app/main/library.cjs');
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'noodle-'));
const put = (at, text = at) => { fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(at, text); };

function library() {
  const dir = path.join(temp(), 'assets');
  const binned = [];
  // A stand-in zip: a text file naming a folder to copy.
  const unzip = async (file, to) => fs.cpSync(fs.readFileSync(file, 'utf8'), to, { recursive: true });
  return { dir, binned, lib: createLibrary({ dir: () => dir, unzip, trash: async (at) => binned.push(at), downloads: () => path.join(dir, '..', 'Downloads') }) };
}

test('modules are added once, whatever the letter case, and read back in order', () => {
  const { lib, dir } = library();
  assert.deepEqual(lib.list(), { modules: [], broken: [] });
  assert.deepEqual(lib.add({ code: ' ZZ 1 ', name: 'Last' }), { ok: true, code: 'ZZ 1', id: 'zz-1' });
  assert.equal(lib.add({ code: 'AA1', name: 'After' }).ok, true);
  assert.equal(lib.add({ code: 'aa1', name: '' }).why, 'taken');
  for (const code of ['', '..', '../x', 'a/b', '.git', 'x'.repeat(30)]) assert.equal(lib.add({ code, name: '' }).why, 'code', code);
  put(path.join(dir, 'BAD', 'module.json'), '{');
  put(path.join(dir, 'JUSTFILES', 'a.pdf'));
  assert.deepEqual([lib.list().modules.map((m) => m.code), lib.list().broken], [['ZZ 1', 'AA1'], ['BAD']]);
});

test('a module added again doesn’t get the ticks of the one that was taken away', () => {
  const { lib } = library();
  assert.equal(lib.add({ code: 'ZZ1', name: '', used: ['aa1', 'zz1', 'zz1-2'] }).id, 'zz1-3');
  assert.equal(lib.add({ code: 'zz1', name: '', used: ['zz1'] }).why, 'taken');
});

test('files are copied in, never replaced, and the same one only once', async () => {
  const { lib, dir } = library();
  lib.add({ code: 'M1', name: '' });
  const from = temp();
  put(path.join(from, 'Sheets', 'PS2.pdf'), 'one');
  put(path.join(from, 'More', 'ps2.pdf'), 'two');
  put(path.join(from, 'More', 'Again', 'PS2.pdf'), 'one');
  put(path.join(from, 'slides.pptx'));
  put(path.join(from, '.hidden.pdf'));
  const inner = temp();
  put(path.join(inner, 'Notes', 'L1.pdf'), 'three');
  put(path.join(from, 'moodle.zip'), inner);
  const got = await lib.bring('M1', [from]);
  const at = path.join(dir, 'M1', 'files');
  assert.deepEqual(Object.fromEntries(fs.readdirSync(at).map((f) => [f, fs.readFileSync(path.join(at, f), 'utf8')])), got.added.length === 3 && Object.fromEntries(got.added.map((a) => [path.basename(a.file), fs.readFileSync(path.join(dir, a.file), 'utf8')])));
  assert.deepEqual(new Set(fs.readdirSync(at).map((f) => f.toLowerCase())).size, 3);
  assert.deepEqual([got.same, got.skipped.map((s) => path.basename(s))], [1, ['slides.pptx']]);
  assert.ok(got.added.some((a) => a.from.endsWith('moodle/Notes/L1.pdf')));
  assert.equal(fs.readFileSync(path.join(from, 'Sheets', 'PS2.pdf'), 'utf8'), 'one');
  const again = await lib.bring('M1', [from]);
  assert.deepEqual([again.added.length, again.same], [0, 4]);
});

test('only module text can be written, with a copy of the last module file kept', () => {
  const { lib, dir } = library();
  lib.add({ code: 'M1', name: 'A' });
  const { mod, setup } = lib.read('M1');
  lib.write('M1', { mod: { ...mod, name: 'B' }, setup, texts: { 'questions/ps1-1.md': '# Question\n\nx\n' } });
  assert.equal(lib.read('M1').mod.name, 'B');
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'M1', 'module.json.bak'), 'utf8')).name, 'A');
  assert.ok(lib.text('M1', 'questions/ps1-1.md').includes('x'));
  for (const name of ['../x.md', 'questions/../../x.md', 'module.json', 'files/a.pdf']) assert.throws(() => lib.write('M1', { mod, texts: { [name]: 'x' } }), name);
  assert.equal(lib.text('M1', '../../secret'), '');
  assert.throws(() => lib.read('../M1'));
  assert.equal(lib.where('../../etc/passwd'), null);
});

test('removing a module puts its folder in the Bin', async () => {
  const { lib, dir, binned } = library();
  lib.add({ code: 'M1', name: 'A' });
  await lib.remove('M1');
  assert.deepEqual(binned, [path.join(dir, 'M1')]);
  await assert.rejects(lib.remove('..'));
});

test('only new PDFs, zips and folders of them are shown from Downloads', () => {
  const { lib, dir } = library();
  const at = path.join(dir, '..', 'Downloads');
  assert.throws(() => lib.arrived(0), 'a folder that cannot be read is not an empty one');
  const start = Date.now() - 1000;
  for (const f of ['new.pdf', 'all.ZIP', 'photo.jpg', 'half.pdf.crdownload', '.secret.pdf', 'Module/Week 1/a.pdf', 'Holiday/b.jpg']) put(path.join(at, f));
  assert.deepEqual(lib.arrived(start).map((f) => f.name).sort(), ['Module', 'all.ZIP', 'new.pdf']);
  assert.deepEqual(lib.arrived(Date.now() + 60000), []);
});

test('scanned pages are added beside what is there, and what they say is kept with the module', () => {
  const { lib, dir } = library();
  lib.add({ code: 'M1', name: '' });
  put(path.join(dir, 'M1', 'files', 'chapter 4.pdf'), 'theirs');
  const picture = fs.readFileSync(new URL('pages/sheet.jpg', import.meta.url)).toString('base64');
  assert.deepEqual(lib.scanned('M1', 'Chapter 4', [picture]).added, [{ file: 'M1/files/Chapter 4 2.pdf', from: 'Chapter 4 2.pdf' }]);
  assert.equal(lib.scanned('M1', '../../x', [picture]).added[0].file, 'M1/files/-..-x.pdf');
  assert.equal(fs.readFileSync(path.join(dir, 'M1', 'files', 'chapter 4.pdf'), 'utf8'), 'theirs');
  assert.throws(() => lib.scanned('M1', 'None', []));
  const file = 'M1/files/Chapter 4 2.pdf';
  assert.equal(lib.reading('M1', file), null);
  lib.keepReading('M1', file, { 1: { lines: [] } }, '# Chapter 4');
  assert.deepEqual(lib.reading('M1', file), { pages: { 1: { lines: [] } } });
  assert.equal(fs.readFileSync(path.join(dir, 'M1', 'reading', 'Chapter 4 2.md'), 'utf8'), '# Chapter 4');
  for (const bad of ['M1/files/../module.json', 'M2/files/a.pdf', 'M1/files/a.txt']) assert.throws(() => lib.keepReading('M1', bad, {}, ''));
});

test('the same file under another name is not added again, and is said to be there', async () => {
  const { lib } = library();
  lib.add({ code: 'M1', name: '' });
  const from = temp();
  put(path.join(from, 'Sheet 1.pdf'), 'one');
  put(path.join(from, 'Sheet 1 (1).pdf'), 'one');
  put(path.join(from, 'Sheet 2.pdf'), 'two');
  const got = await lib.bring('M1', [from]);
  assert.deepEqual([got.added.length, got.same], [2, 1]);
  const again = await lib.bring('M1', [path.join(from, 'Sheet 2.pdf')]);
  assert.deepEqual([again.added, again.there], [[], [{ file: 'M1/files/Sheet 2.pdf', from: 'Sheet 2.pdf' }]]);
});

test('adding files says how many are in', async () => {
  const { lib, dir } = library();
  lib.add({ code: 'M1', name: '' });
  const from = path.join(dir, '..', `from-${path.basename(dir)}`);
  for (const n of ['a', 'b', 'c']) put(path.join(from, `${n}.pdf`), n);
  const steps = [];
  await lib.bring('M1', [from], (s) => steps.push(s));
  assert.deepEqual(steps, [0, 1, 2].map((done) => ({ done, total: 3 })));
  fs.rmSync(from, { recursive: true });
});

test('PowerPoint and Word files go in as PDFs, unless the same file is there as a PDF', async () => {
  const dir = path.join(temp(), 'assets');
  const toPdf = async (file) => { if (/bad/.test(file)) throw new Error('no'); return { pdf: Buffer.from(`pdf of ${path.basename(file)}`), lost: /sheet/.test(file) ? 2 : 0 }; };
  const lib = createLibrary({ dir: () => dir, toPdf, downloads: () => path.join(dir, '..', 'Downloads') });
  lib.add({ code: 'M1', name: '' });
  const from = path.join(temp(), 'Week 1');
  for (const name of ['Lecture 1.pptx', 'Lecture 2.PPTX', 'lecture 2.pdf', 'sheet.docx', '~$sheet.docx', 'bad.docx', 'old.ppt']) put(path.join(from, name));
  const got = await lib.bring('M1', [from]);
  assert.deepEqual(got.added.map((f) => f.file).sort(), ['M1/files/Lecture 1.pdf', 'M1/files/lecture 2.pdf', 'M1/files/sheet.pdf']);
  assert.deepEqual([got.skipped.sort(), got.rough], [['Week 1/bad.docx', 'Week 1/old.ppt'], ['sheet.pdf']]);
  assert.equal((await lib.bring('M1', [from])).same, 3);
  assert.equal(fs.readFileSync(path.join(from, 'sheet.docx'), 'utf8'), path.join(from, 'sheet.docx'));
});
