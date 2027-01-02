// Turns the equations in PowerPoint and Word files into MathML, which the page that prints them can draw.
const { nodes, kid, kids, into, words, safe } = require('./xml.cjs');

const val = (node, ...path) => into(node, ...path)?.at['m:val'];
const row = (list) => (list.length === 1 ? list[0] : `<mrow>${list.join('')}</mrow>`);
const inside = (node) => row(nodes(node).flatMap(turn));
const BIG = /^[∑∏∐⋃⋂⨁⨂⋁⋀]$/;

// One run of maths: numbers, names and signs each get their own mark, so they are spaced as maths.
function run(node) {
  const upright = ['p', 'b'].includes(val(node, 'm:rPr', 'm:sty')) || kid(kid(node, 'm:rPr'), 'm:nor');
  const text = kids(node, 'm:t').map(words).join('');
  if (kid(kid(node, 'm:rPr'), 'm:nor')) return [`<mtext>${safe(text)}</mtext>`];
  return [...text.matchAll(/\d+(?:[.,]\d+)*|\p{L}|\s+|[^\d\p{L}\s]/gu)].map(([t]) => {
    if (/^\d/.test(t)) return `<mn>${t}</mn>`;
    if (/^\p{L}$/u.test(t)) return `<mi${upright ? ' mathvariant="normal"' : ''}>${safe(t)}</mi>`;
    return t.trim() ? `<mo>${safe(t === '-' ? '−' : t)}</mo>` : '<mspace width="0.25em"></mspace>';
  });
}

const word = (text) => `<mi>${safe(text)}</mi>`;
const TURN = {
  'm:f': (n) => {
    const kind = val(n, 'm:fPr', 'm:type');
    const [top, bottom] = [inside(kid(n, 'm:num')), inside(kid(n, 'm:den'))];
    return kind === 'lin' || kind === 'skw' ? `<mrow>${top}<mo>/</mo>${bottom}</mrow>` : `<mfrac${kind === 'noBar' ? ' linethickness="0"' : ''}>${top}${bottom}</mfrac>`;
  },
  'm:sSup': (n) => `<msup>${inside(kid(n, 'm:e'))}${inside(kid(n, 'm:sup'))}</msup>`,
  'm:sSub': (n) => `<msub>${inside(kid(n, 'm:e'))}${inside(kid(n, 'm:sub'))}</msub>`,
  'm:sSubSup': (n) => `<msubsup>${inside(kid(n, 'm:e'))}${inside(kid(n, 'm:sub'))}${inside(kid(n, 'm:sup'))}</msubsup>`,
  'm:sPre': (n) => `<mmultiscripts>${inside(kid(n, 'm:e'))}<mprescripts></mprescripts>${inside(kid(n, 'm:sub'))}${inside(kid(n, 'm:sup'))}</mmultiscripts>`,
  'm:rad': (n) => {
    const deg = kid(n, 'm:deg');
    return words(deg).trim() ? `<mroot>${inside(kid(n, 'm:e'))}${inside(deg)}</mroot>` : `<msqrt>${inside(kid(n, 'm:e'))}</msqrt>`;
  },
  'm:nary': (n) => {
    const sign = val(n, 'm:naryPr', 'm:chr') ?? '∫';
    const [low, high] = [words(kid(n, 'm:sub')).trim(), words(kid(n, 'm:sup')).trim()];
    const above = (val(n, 'm:naryPr', 'm:limLoc') ?? (BIG.test(sign) ? 'undOvr' : 'subSup')) === 'undOvr';
    const [both, under, over] = above ? ['munderover', 'munder', 'mover'] : ['msubsup', 'msub', 'msup'];
    const mark = `<mo largeop="true">${safe(sign)}</mo>`;
    const [a, b] = [inside(kid(n, 'm:sub')), inside(kid(n, 'm:sup'))];
    const whole = low && high ? `<${both}>${mark}${a}${b}</${both}>` : low ? `<${under}>${mark}${a}</${under}>` : high ? `<${over}>${mark}${b}</${over}>` : mark;
    return `<mrow>${whole}${inside(kid(n, 'm:e'))}</mrow>`;
  },
  'm:d': (n) => {
    const [open, close, between] = ['m:begChr', 'm:endChr', 'm:sepChr'].map((k, i) => val(n, 'm:dPr', k) ?? '()|'[i]);
    const fence = (c) => (c ? `<mo stretchy="true">${safe(c)}</mo>` : '');
    return `<mrow>${fence(open)}${kids(n, 'm:e').map(inside).join(fence(between))}${fence(close)}</mrow>`;
  },
  'm:func': (n) => `<mrow>${inside(kid(n, 'm:fName'))}<mspace width="0.17em"></mspace>${inside(kid(n, 'm:e'))}</mrow>`,
  'm:limLow': (n) => `<munder>${inside(kid(n, 'm:e'))}${inside(kid(n, 'm:lim'))}</munder>`,
  'm:limUpp': (n) => `<mover>${inside(kid(n, 'm:e'))}${inside(kid(n, 'm:lim'))}</mover>`,
  'm:acc': (n) => `<mover accent="true">${inside(kid(n, 'm:e'))}<mo>${safe({ '̂': '^', '̃': '~', '̅': '¯', '̇': '˙', '̈': '¨', '⃗': '→' }[val(n, 'm:accPr', 'm:chr') ?? '̂'] ?? val(n, 'm:accPr', 'm:chr'))}</mo></mover>`,
  'm:bar': (n) => (val(n, 'm:barPr', 'm:pos') === 'top' ? `<mover>${inside(kid(n, 'm:e'))}<mo stretchy="true">¯</mo></mover>` : `<munder>${inside(kid(n, 'm:e'))}<mo stretchy="true">_</mo></munder>`),
  'm:groupChr': (n) => {
    const top = val(n, 'm:groupChrPr', 'm:pos') === 'top';
    return `<m${top ? 'over' : 'under'}>${inside(kid(n, 'm:e'))}<mo stretchy="true">${safe(val(n, 'm:groupChrPr', 'm:chr') ?? '⏟')}</mo></m${top ? 'over' : 'under'}>`;
  },
  'm:m': (n) => `<mtable>${kids(n, 'm:mr').map((r) => `<mtr>${kids(r, 'm:e').map((e) => `<mtd>${inside(e)}</mtd>`).join('')}</mtr>`).join('')}</mtable>`,
  'm:eqArr': (n) => `<mtable>${kids(n, 'm:e').map((e) => `<mtr><mtd style="text-align:left">${inside(e).replace(/<mo>&amp;<\/mo>/g, '')}</mtd></mtr>`).join('')}</mtable>`,
};

const turn = (node) => {
  if (node.name === 'm:r') {
    // A name such as sin or lim is one word, not letters multiplied together.
    const text = kids(node, 'm:t').map(words).join('');
    return /^[a-z]{2,}$/i.test(text) && ['p', 'b'].includes(val(node, 'm:rPr', 'm:sty')) ? [word(text)] : run(node);
  }
  if (TURN[node.name]) return [TURN[node.name](node)];
  if (/Pr$/.test(node.name)) return [];
  return nodes(node).flatMap(turn);
};

// An m:oMath, or an m:oMathPara, which stands on a line of its own.
function mathml(node) {
  const own = node.name === 'm:oMathPara';
  const list = own ? kids(node, 'm:oMath') : [node];
  return list.map((m) => `<math${own ? ' display="block"' : ''}>${row(nodes(m).flatMap(turn))}</math>`).join('');
}

module.exports = { mathml };
