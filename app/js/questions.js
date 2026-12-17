// The written side of a question lives with the course files, in <module code>/questions/<question id>.md
import { parseQuestion } from './markdown.js';

export const questionFile = (mod, q) => `${mod.code}/questions/${q.id}.md`;

const read = new Map();

export function questionText(mod, q) {
  const file = questionFile(mod, q);
  if (!read.has(file)) {
    const text = fetch(`noodle://app/assets/${file.split('/').map(encodeURIComponent).join('/')}`)
      .then((r) => { if (!r.ok) throw new Error(file); return r.text(); })
      .then(parseQuestion)
      // Not there yet, so look again next time.
      .catch(() => { read.delete(file); return { question: '', answer: '' }; });
    read.set(file, text);
  }
  return read.get(file);
}
