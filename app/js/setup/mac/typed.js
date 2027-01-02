// Maths that the free model typed into a sentence as it would be on a keyboard, such as "2^23" and "sqrt(2gh)", put into LaTeX.

const ROOT = /(?<![\w\\.])(?:sqrt|√)\s?\(([^()$`]{1,40})\)/g;
const POWER = /(?<![\w\\{^)])(\d+(?:\.\d+)?|[A-Za-z]|\d+[A-Za-z]|\([^()]{1,20}\))\^(?:\{([^{}]{1,20})\}|\(([^()]{1,20})\)|(-?(?:\d+|[A-Za-z])))(?![\w^({])/g;
const ASIDE = /(\$\$[^$]*\$\$|\$[^$]*\$|`[^`]*`)/;
const outside = (words, change) => words.split(ASIDE).map((part, k) => (k % 2 ? part : change(part))).join('');
const braced = (x) => x.trim().replace(/\^(\w{2,})/g, '^{$1}');

// LaTeX that the model left without its dollar signs, such as "at 30^{\circ}" and "\mu_{k} is small". Anything in `ASIDE` is left alone,
// and so is program code.
const GROUP = '\\{(?:[^{}$]|\\{[^{}$]*\\})*\\}';
const RUN = new RegExp(`(?:[^\\s\\\\\`{}$*|]|\\\\[a-zA-Z]+|${GROUP})+`, 'g');
export function dollared(words) {
  if (/^ {0,3}(?:```|~~~)|\\begin\{/m.test(words) || (words.match(/\$/g) || []).length % 2) return words;
  return outside(words, (part) => part.replace(RUN, (run) => {
    if (!/\\[a-zA-Z]{2,}|[\^_]\{/.test(run)) return run;
    const [, before, inside, after] = /^([("'“‘]*)(.*?)([.,;:!?"'”’)]*)$/s.exec(run);
    const [open, close] = [(inside.match(/\(/g) || []).length, (inside.match(/\)/g) || []).length];
    // "(\mu_{k})" has its brackets outside, and "f(\pi)" inside.
    return open > close && after.startsWith(')') ? `${before}$${inside})$${after.slice(1)}` : `${before}$${inside}$${after}`;
  }));
}

export function powers(words) {
  const rooted = outside(words, (part) => part.replace(ROOT, (_, x) => `$\\sqrt{${braced(x)}}$`));
  return outside(rooted, (part) => part.replace(POWER, (_, x, a, b, c) => `$${x}^{${a ?? b ?? c}}$`));
}
