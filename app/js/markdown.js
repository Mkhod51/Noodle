// Turns a question file into text to copy and an answer to show. Maths is LaTeX between $ or $$.
import { Marked } from '../../node_modules/marked/lib/marked.esm.js';
import katex from '../../node_modules/katex/dist/katex.mjs';

const escape = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const math = (strict) => (tex, displayMode) => katex.renderToString(tex, { displayMode, throwOnError: strict, strict: 'ignore', output: 'html' });

function build(strict) {
  const tex = math(strict);
  const block = {
    name: 'mathBlock',
    level: 'block',
    start: (src) => src.match(/\$\$/)?.index,
    tokenizer(src) {
      const m = /^ {0,3}\$\$([\s\S]+?)\$\$[ \t]*(?:\n|$)/.exec(src);
      return m ? { type: 'mathBlock', raw: m[0], text: m[1].trim() } : undefined;
    },
    renderer: (t) => tex(t.text, true),
  };
  const inline = {
    name: 'mathInline',
    level: 'inline',
    start: (src) => src.match(/\$/)?.index,
    tokenizer(src) {
      const big = /^\$\$([\s\S]+?)\$\$/.exec(src);
      if (big) return { type: 'mathInline', raw: big[0], text: big[1].trim(), big: true };
      const m = /^\$((?:\\[\s\S]|[^$\\])+?)\$(?!\d)/.exec(src);
      return m ? { type: 'mathInline', raw: m[0], text: m[1].trim() } : undefined;
    },
    renderer: (t) => tex(t.text, !!t.big),
  };
  // Raw HTML in a file is shown as text, never run.
  return new Marked({ extensions: [block, inline], renderer: { html: (t) => escape(t.text), image: (t) => escape(t.text), link(t) { return this.parser.parseInline(t.tokens); } } });
}

const loose = build(false);
const strict = build(true);

export const toHtml = (text) => loose.parse(text);
export const toInlineHtml = (text) => loose.parseInline(text);
export const toHtmlStrict = (text) => strict.parse(text);

// A question file has a "# Question" part, then "# Official answer" typed out if there is one, for copying,
// and "# Answer" for ours, which can be left out when the official one says it all.
export function parseQuestion(text) {
  const parts = { question: '', official: '', answer: '' };
  let now = null;
  for (const line of text.replace(/\r/g, '').split('\n')) {
    const m = /^# (Question|Official answer|Answer)\s*$/.exec(line);
    if (m) now = m[1].split(' ')[0].toLowerCase();
    else if (now) parts[now] += `${line}\n`;
  }
  return { question: parts.question.trim(), official: parts.official.trim(), answer: parts.answer.trim() };
}
