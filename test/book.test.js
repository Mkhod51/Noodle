import test from 'node:test';
import assert from 'node:assert/strict';
import { bookOf, contentsLinks, indexLinks, linksFor } from '../app/js/book.js';

const at = (text, left, top) => ({ text, node: text, left, right: left + 10, top, bottom: top + 10 });
const cut = (hit) => hit.node.slice(hit.start, hit.end);

test('an index entry links every page it lists, and nothing in its name', () => {
  const hits = indexLinks([at('Memorylessness, 74, 139, 150', 0, 0), at('M/G/1 queue, 520', 0, 20), at('80/20 rule', 0, 40), at('113', 5, 60)], 548);
  assert.deepEqual(hits.map(cut), ['74', '139', '150', '520', '113']);
});

test('the page\'s own number is not a link', () => assert.deepEqual(indexLinks([at('548', 0, 0)], 548), []));

test('a contents line links from its start to its page', () => {
  const hits = contentsLinks([at('16.1', 0, 0), at('Towards More General Estimators', 20, 1), at('265', 200, 0), at('Part V', 0, 30), at('16.10', 0, 60)], 10);
  assert.deepEqual(hits.map((h) => [h.page, h.left]), [[265, 0]]);
});

test('links go to the PDF page, not the printed one, and stay inside the book', () => {
  const mod = { files: [{ files: [{ file: 'a.pdf' }, { file: 'b.pdf', index: [90, 95], offset: 22 }] }] };
  assert.equal(bookOf(mod, 'a.pdf'), null);
  const went = [];
  const links = linksFor(bookOf(mod, 'b.pdf'), (p) => went.push(p));
  assert.equal(links(89, 95), null);
  links(90, 95).go(10);
  assert.deepEqual(went, [32]);
  assert.deepEqual(links(90, 95).find([at('A, 10, 90', 0, 0)]).map((h) => h.page), [10]);
});
