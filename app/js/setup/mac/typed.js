// Maths that the free model typed into a sentence as it would be on a keyboard, such as "2^23" and "sqrt(2gh)", put into LaTeX.

const ROOT = /(?<![\w\\.])(?:sqrt|√)\s?\(([^()$`]{1,40})\)/g;
const POWER = /(?<![\w\\{^)])(\d+(?:\.\d+)?|[A-Za-z]|\d+[A-Za-z]|\([^()]{1,20}\))\^(?:\{([^{}]{1,20})\}|\(([^()]{1,20})\)|(-?(?:\d+|[A-Za-z])))(?![\w^({])/g;
const ASIDE = /(\$\$[^$]*\$\$|\$[^$]*\$|`[^`]*`)/;
const outside = (words, change) => words.split(ASIDE).map((part, k) => (k % 2 ? part : change(part))).join('');
const braced = (x) => x.trim().replace(/\^(\w{2,})/g, '^{$1}');

export function powers(words) {
  const rooted = outside(words, (part) => part.replace(ROOT, (_, x) => `$\\sqrt{${braced(x)}}$`));
  return outside(rooted, (part) => part.replace(POWER, (_, x, a, b, c) => `$${x}^{${a ?? b ?? c}}$`));
}
