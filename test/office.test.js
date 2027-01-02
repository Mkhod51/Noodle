import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { parse, words, kid } from '../app/main/office/xml.cjs';
import { mathml } from '../app/main/office/maths.cjs';
import { slidesPage, numbered } from '../app/main/office/slides.cjs';
import { documentPage } from '../app/main/office/document.cjs';
import { chartPicture } from '../app/main/office/charts.cjs';
import { symbols } from '../app/main/office/draw.cjs';
import { createOffice, timeless, TURNS } from '../app/main/office.cjs';

// An unzipped file, from { 'word/document.xml': '<...>' }. Links are [id, type, target].
function unzipped(t, parts) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'noodle-parts-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [name, text] of Object.entries(parts)) { fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true }); fs.writeFileSync(path.join(dir, name), text); }
  return dir;
}
const links = (...list) => `<Relationships>${list.map(([id, type, to, mode]) => `<Relationship Id="${id}" Type="http://x/${type}" Target="${to}"${mode ? ` TargetMode="${mode}"` : ''}/>`).join('')}</Relationships>`;
const plain = (html) => html.replace(/<style>[\s\S]*?<\/style>/, '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const r = (t) => `<m:r><m:t>${t}</m:t></m:r>`;

test('the XML reader keeps words, spaces and signs as they are', () => {
  const tree = parse('<?xml version="1.0"?><!-- no --><a:p x="1 &amp; 2"><a:t> f &lt; g&#x3b1; </a:t><a:br/><a:t><![CDATA[<b>]]></a:t></a:p>');
  assert.equal(tree.at.x, '1 & 2');
  assert.equal(words(tree), ' f < gα <b>');
  assert.equal(kid(tree, 'a:br').kids.length, 0);
});

test('equations become MathML', () => {
  const made = mathml(parse(`<m:oMath><m:f><m:num>${r('λ')}</m:num><m:den>${r('2μ')}</m:den></m:f><m:sSup><m:e>${r('x')}</m:e><m:sup>${r('10')}</m:sup></m:sSup><m:rad><m:deg/><m:e>${r('a&lt;b')}</m:e></m:rad></m:oMath>`));
  assert.equal(made, '<math><mrow><mfrac><mi>λ</mi><mrow><mn>2</mn><mi>μ</mi></mrow></mfrac><msup><mi>x</mi><mn>10</mn></msup><msqrt><mrow><mi>a</mi><mo>&lt;</mo><mi>b</mi></mrow></msqrt></mrow></math>');
  assert.match(mathml(parse(`<m:oMath><m:nary><m:naryPr><m:chr m:val="∑"/></m:naryPr><m:sub>${r('n')}</m:sub><m:sup/><m:e>${r('p')}</m:e></m:nary></m:oMath>`)), /<munder><mo largeop="true">∑<\/mo><mi>n<\/mi><\/munder>/);
});

test('numbers and symbols come out as the file shows them', () => {
  assert.deepEqual(['arabicPeriod', 'alphaLcParenBoth', 'romanUcPeriod', 'alphaUcParenR'].map((k) => numbered(k, 4)), ['4.', '(d)', 'IV.', 'D)']);
  assert.equal(symbols('a\uf0ae', 'Symbol'), 'α→');
  assert.equal(symbols('à', 'Wingdings'), '→');
  assert.equal(symbols('à la', 'Calibri'), 'à la');
});

const box = (x, y, w, h) => `<a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm>`;
const slide = (shapes, more = '') => `<p:sld${more}><p:cSld><p:spTree>${shapes}</p:spTree></p:cSld></p:sld>`;
const sp = (ph, where, body) => `<p:sp><p:nvSpPr><p:nvPr>${ph}</p:nvPr></p:nvSpPr><p:spPr>${where}</p:spPr><p:txBody><a:bodyPr/>${body}</p:txBody></p:sp>`;
const deck = (extra = {}) => ({
  'ppt/presentation.xml': '<p:presentation><p:sldIdLst><p:sldId r:id="r2"/><p:sldId r:id="r1"/><p:sldId r:id="r3"/></p:sldIdLst><p:sldSz cx="9144000" cy="5143500"/></p:presentation>',
  'ppt/_rels/presentation.xml.rels': links(['r1', 'slide', 'slides/slide1.xml'], ['r2', 'slide', 'slides/slide2.xml'], ['r3', 'slide', 'slides/slide3.xml']),
  'ppt/slides/slide1.xml': slide(sp('<p:ph type="body" idx="1"/>', '', '<a:p><a:r><a:t>Second &amp; last</a:t></a:r></a:p><a:p><a:pPr><a:buAutoNum type="arabicPeriod"/></a:pPr><a:r><a:t>one</a:t></a:r></a:p><a:p><a:pPr><a:buAutoNum type="arabicPeriod"/></a:pPr><a:r><a:t>two</a:t></a:r></a:p>')),
  'ppt/slides/_rels/slide1.xml.rels': links(['r1', 'slideLayout', '../slideLayouts/slideLayout1.xml']),
  'ppt/slides/slide2.xml': slide(`${sp('<p:ph type="title"/>', box(0, 0, 9144000, 914400), '<a:p><a:r><a:t>First</a:t></a:r></a:p>')}<p:pic><p:nvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="r9"/></p:blipFill><p:spPr>${box(0, 0, 12700, 12700)}</p:spPr></p:pic>`),
  'ppt/slides/_rels/slide2.xml.rels': links(['r9', 'image', '../media/old.emf']),
  'ppt/media/old.emf': 'x',
  'ppt/slides/slide3.xml': slide(sp('', box(0, 0, 1, 1), '<a:p><a:r><a:t>Hidden</a:t></a:r></a:p>'), ' show="0"'),
  'ppt/slideLayouts/slideLayout1.xml': `<p:sldLayout><p:cSld><p:spTree>${sp('<p:ph type="body" idx="1"/>', box(127000, 254000, 1270000, 1270000), '<a:p><a:r><a:t>Click to add</a:t></a:r></a:p>')}${sp('', box(0, 0, 9144000, 12700), '<a:p><a:r><a:t>Made-up college</a:t></a:r></a:p>')}</p:spTree></p:cSld></p:sldLayout>`,
  ...extra,
});

test('slides come in their order, placed where the layout says, without hidden ones or prompts', (t) => {
  const { html, lost, pages } = slidesPage(unzipped(t, deck()));
  assert.equal(pages, 2);
  assert.equal(plain(html), 'First Made-up college Second &amp; last 1. one 2. two');
  assert.match(html, /left:10pt;top:20pt;width:100pt;height:100pt/);
  assert.match(html, /size: 720pt 405pt/);
  assert.equal(lost, 1, 'an old Windows drawing is counted, not passed over');
});

test('nothing outside the file is read or fetched', (t) => {
  const away = (to, mode) => deck({ 'ppt/slides/_rels/slide2.xml.rels': links(['r9', 'image', to, mode]) });
  for (const [to, mode] of [['http://x.test/a.png', 'External'], ['../../../../../../../etc/a.png', undefined]]) {
    const { html, lost } = slidesPage(unzipped(t, away(to, mode)));
    assert.ok(!html.includes('<img') && lost === 1, to);
  }
  const shouted = deck({ 'ppt/slides/slide3.xml': slide(sp('', box(0, 0, 1, 1), '<a:p><a:r><a:t>&lt;script&gt;</a:t></a:r></a:p>')) });
  assert.ok(!/<script/i.test(slidesPage(unzipped(t, shouted)).html));
});

const para = (text, pPr = '') => `<w:p><w:pPr>${pPr}</w:pPr><w:r><w:t>${text}</w:t></w:r></w:p>`;
const item = (level, id = '1') => `<w:numPr><w:ilvl w:val="${level}"/><w:numId w:val="${id}"/></w:numPr>`;
const word = (body, extra = {}) => ({
  'word/document.xml': `<w:document><w:body>${body}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/></w:sectPr></w:body></w:document>`,
  'word/_rels/document.xml.rels': links(['r1', 'numbering', 'numbering.xml'], ['r2', 'footnotes', 'footnotes.xml']),
  'word/numbering.xml': '<w:numbering><w:abstractNum w:abstractNumId="7"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="Q%1."/></w:lvl><w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="lowerLetter"/><w:lvlText w:val="(%2)"/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="7"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="7"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num></w:numbering>',
  'word/footnotes.xml': '<w:footnotes><w:footnote w:id="2"><w:p><w:r><w:t>A note.</w:t></w:r></w:p></w:footnote></w:footnotes>',
  ...extra,
});

test('a Word list gets the numbers Word would show', (t) => {
  const { html } = documentPage(unzipped(t, word([para('Name it', item(0)), para('first', item(1)), para('second', item(1)), para('Plain'), para('Prove it', item(0)), para('again', item(1)), para('New list', item(0, '2'))].join(''))));
  assert.equal(plain(html), 'Q1. Name it (a) first (b) second Plain Q2. Prove it (a) again Q1. New list');
  assert.match(html, /size: 612pt 792pt/);
});

test('crossed out and hidden words stay out of a Word file, and marks, tables and notes stay in', (t) => {
  const right = para('Find it.</w:t><w:tab/><w:t>[5 marks]', '<w:tabs><w:tab w:val="right" w:pos="9000"/></w:tabs>');
  const cell = (text, more = '') => `<w:tc><w:tcPr>${more}</w:tcPr>${para(text)}</w:tc>`;
  const { html } = documentPage(unzipped(t, word(`<w:p><w:r><w:t>Kept</w:t><w:footnoteReference w:id="2"/></w:r><w:del><w:r><w:delText>gone</w:delText></w:r></w:del><w:r><w:rPr><w:vanish/></w:rPr><w:t>answer</w:t></w:r><w:r><w:instrText>PAGE</w:instrText></w:r></w:p>${right}<w:tbl><w:tblGrid><w:gridCol w:w="100"/><w:gridCol w:w="100"/></w:tblGrid><w:tr>${cell('a', '<w:vMerge w:val="restart"/>')}${cell('b')}</w:tr><w:tr>${cell('', '<w:vMerge/>')}${cell('c')}</w:tr></w:tbl>`)));
  assert.equal(plain(html), 'Kept 1 Find it. [5 marks] a b c 1 A note.');
  assert.match(html, /class="p ends"[^>]*><div>.*Find it\..*<\/div><div>.*\[5 marks\].*<\/div>/);
  assert.match(html, /rowspan="2"/);
});

test('a chart is drawn from the numbers in the file, and one of an unknown kind is not', () => {
  const values = (...list) => `<c:numRef><c:numCache>${list.map((v, i) => `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`).join('')}</c:numCache></c:numRef>`;
  const chart = (kind) => parse(`<c:chartSpace><c:chart><c:plotArea><c:${kind}><c:ser><c:cat>${values('Mon', 'Tue')}</c:cat><c:val>${values(5, 10)}</c:val></c:ser></c:${kind}></c:plotArea></c:chart></c:chartSpace>`);
  const made = chartPicture(chart('barChart'), 200, 100, { accent1: '#112233' });
  const tall = [...made.matchAll(/<rect [^>]*height="([\d.]+)" fill="#112233"/g)].map((m) => Number(m[1]));
  assert.ok(tall.length === 2 && Math.abs(tall[1] / tall[0] - 2) < 0.02, `${tall}`);
  assert.match(made, />Tue</);
  assert.equal(chartPicture(chart('radarChart'), 200, 100, {}), null);
});

test('the same file always gives the same PDF, and nothing is left behind', async (t) => {
  const dated = (d) => Buffer.from(`/CreationDate (D:${d}00+00'00')\n/ModDate (D:${d}00+00'00')`, 'latin1');
  assert.ok(timeless(dated('202701020304')).equals(timeless(dated('202801020304'))));
  assert.equal(timeless(dated('202701020304')).length, dated('202701020304').length);
  const file = path.join(unzipped(t, { 'Week 1.docx': 'zip' }), 'Week 1.docx');
  let seen;
  const unzip = async (from, to) => { for (const [name, text] of Object.entries(word(para('Hello')))) { fs.mkdirSync(path.dirname(path.join(to, name)), { recursive: true }); fs.writeFileSync(path.join(to, name), text); } };
  const got = await createOffice({ unzip, print: async (page) => { seen = page; return Buffer.from(plain(fs.readFileSync(page, 'utf8'))); } })(file);
  assert.equal(`${got.pdf}`, 'Hello');
  assert.ok(!fs.existsSync(seen) && fs.readFileSync(file, 'utf8') === 'zip');
  assert.ok(TURNS.test('a.PPTX') && !TURNS.test('a.ppt') && !TURNS.test('a.key'));
});
