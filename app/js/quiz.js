// The quiz for a subtopic lives with the course files, in <module code>/quiz/<subtopic id>.md. Each question is
//   ? What is asked
//   + the right choice
//   - a wrong one, usually three of them
//   = why it is right
// A line that starts with none of these carries on from the line above, and so does everything between lines of ```.
import { courseText } from './course.js';

// Extra practice with nothing to read has no quiz either.
export const hasQuiz = (sub) => sub.notes.length + sub.textbook.length > 0;

export const quizFile = (mod, sub) => `${mod.code}/quiz/${sub.id}.md`;

// A quiz whose questions were all taken out is an empty file, not a missing one.
export const quizText = (mod, sub) => courseText(quizFile(mod, sub), (text) => { const quiz = parseQuiz(text); quiz.emptied = !quiz.length && text.length > 0; return quiz; });

export function parseQuiz(text) {
  const quiz = [];
  let add = null;
  let code = false;
  for (const line of text.replace(/\r/g, '').split('\n')) {
    // A line of program code can start with any of them.
    const fence = /^\s*(?:```|~~~)/.test(line);
    const [, mark, rest] = (!code && !fence && /^([?+=-]) (.*)$/.exec(line)) || [];
    if (fence) code = !code;
    const q = quiz.at(-1);
    if (mark === '?') {
      const now = { ask: rest, choices: [], why: '' };
      quiz.push(now);
      add = (more) => { now.ask += more; };
    } else if (mark && !q) add = null;
    else if (mark === '=') { q.why = rest; add = (more) => { q.why += more; }; }
    else if (mark) {
      const choice = { text: rest, right: mark === '+' };
      q.choices.push(choice);
      add = (more) => { choice.text += more; };
    } else add?.(`\n${line}`);
  }
  for (const q of quiz) {
    q.ask = q.ask.trim();
    q.why = q.why.trim();
    for (const c of q.choices) c.text = c.text.trim();
    q.choices = mix(q.choices, q.ask);
  }
  return quiz;
}

// The right choice is written first, so mix them. The same question always comes out in the same order.
function mix(list, seed) {
  let n = 2166136261;
  for (const c of seed) n = Math.imul(n ^ c.charCodeAt(0), 16777619);
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    n = Math.imul(n ^ (n >>> 15), 2246822519) + i;
    const j = (n >>> 0) % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
