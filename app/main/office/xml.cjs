// A small reader for the XML inside PowerPoint and Word files. Each node is { name, at, kids }, and text is a string among
// the kids. Names keep their prefix, because Office always writes the same ones.
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = (s) => s.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) => {
  const code = hex ? parseInt(hex, 16) : dec ? Number(dec) : 0;
  return code ? (code <= 0x10ffff ? String.fromCodePoint(code) : '') : NAMED[name] ?? all;
});

const TOKEN = /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<![^>]*>|<\/[^>]*>|<([^\s/>]+)((?:\s+[^\s=]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;

function parse(text) {
  const root = { name: '', at: {}, kids: [] };
  const open = [root];
  for (const m of String(text).matchAll(TOKEN)) {
    if (m[2]) {
      const node = { name: m[2], at: {}, kids: [] };
      for (const a of m[3].matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) node.at[a[1]] = plain(a[2] ?? a[3]);
      open.at(-1).kids.push(node);
      if (!m[4]) open.push(node);
    } else if (m[0].startsWith('</')) { if (open.length > 1) open.pop(); }
    else if (m[1] !== undefined) open.at(-1).kids.push(m[1]);
    else if (m[5] !== undefined) open.at(-1).kids.push(plain(m[5]));
  }
  return root.kids.find((k) => k.name) ?? root;
}

// The first child with one of these names, every child with one, and the same any number of levels down.
const nodes = (node) => (node?.kids ?? []).filter((k) => k.name);
const kid = (node, ...names) => nodes(node).find((k) => names.includes(k.name));
const kids = (node, ...names) => nodes(node).filter((k) => names.includes(k.name));
const into = (node, ...path) => path.reduce((n, name) => kid(n, name), node);
function* walk(node) { for (const k of nodes(node)) { yield k; yield* walk(k); } }
const deep = (node, ...names) => { for (const k of walk(node)) if (names.includes(k.name)) return k; return undefined; };
const words = (node) => (node?.kids ?? []).map((k) => (typeof k === 'string' ? k : words(k))).join('');

const safe = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

module.exports = { parse, nodes, kid, kids, into, walk, deep, words, safe };
