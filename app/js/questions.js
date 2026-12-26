// The written side of a question lives with the course files, in <module code>/questions/<question id>.md
import { courseText } from './course.js';
import { parseQuestion } from './markdown.js';

export const questionFile = (mod, q) => `${mod.code}/questions/${q.id}.md`;

export const questionText = (mod, q) => courseText(questionFile(mod, q), parseQuestion);

// What the copy buttons put on the clipboard. `what` is question, answer or both. Empty when a part isn't written yet.
export function copyText(mod, q, { question, official, answer }, what) {
  const name = `${mod.code}, ${q.source}`;
  const asked = question && [question, q.hint].filter(Boolean).join('\n\n');
  const answered = [
    official && `Official answer:\n\n${official}`,
    answer && `${official ? 'Extra explanation, written by Claude' : 'Answer, written by Claude'}:\n\n${answer}`,
  ].filter(Boolean).join('\n\n');
  const parts = { question: [asked], answer: [answered], both: [asked, answered] }[what];
  return parts.every(Boolean) ? `${[name, ...parts].join('\n\n')}\n` : '';
}
