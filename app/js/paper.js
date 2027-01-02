// A past paper as it is sat: its questions in order, what each is worth, how long there is and how many to answer.
// Pure, so it can be tested without a screen. Questions are kept under their subtopics, often a part at a time, so they are put
// back together here by the number in their source, "Summer 2025, question 1(a), 5 marks".
import { guessKind } from './setup/kinds.js';

const PAPERS = /\b(papers?|exams?|class tests?|mocks?)\b/i;

// Every past paper of a module that has questions in Noodle: { file, name, questions: [{ q, sub }] }.
export function papersOf(mod) {
  const on = new Map();
  for (const sub of mod.subtopics) for (const q of sub.questions) {
    const file = q.question[0]?.file;
    if (!on.has(file)) on.set(file, []);
    on.get(file).push({ q, sub });
  }
  return mod.files.flatMap((group) => group.files
    .filter(({ file }) => on.has(file) && (PAPERS.test(group.name) || guessKind(file.split('/').at(-1)) === 'paper'))
    .map(({ name, file }) => ({ name, file, questions: on.get(file) })));
}

// "question 2(a)(i)-(iv), 15 marks and (b), 5 marks" is number 2, its parts (a)(i)-(iv) and (b), worth 20.
function read(source) {
  const at = /\bquestion\s+([A-Z]{0,2}\d+(?:\.\d+)*)(.*)$/i.exec(source) || /\b(?:exercise|problem|q)\.?\s*([A-Z]{0,2}\d+(?:\.\d+)*)(.*)$/i.exec(source);
  const worth = [...source.matchAll(/(\d+) marks?\b/gi)].reduce((sum, m) => sum + Number(m[1]), 0);
  const parts = at ? at[2].replace(/,?\s*\d+ marks?\b/gi, '').replace(/\s+,/g, ',').replace(/^[\s,]+|[\s,]+$/g, '') : '';
  return { number: at?.[1] || null, parts: /^\(?[a-z]/i.test(parts) ? parts : '', worth };
}

// The marks written in a question: "[5 marks]", "(5 marks)", or only "[5]" at the end of a line. Its total is often there too.
export function marksIn(text) {
  const sum = (list) => list.reduce((a, b) => a + b, 0);
  const plain = text.replace(/```[\s\S]*?```|\$\$[\s\S]*?\$\$|\$[^$\n]*\$/g, ' ');
  const all = [...plain.matchAll(/[[(]\s*(\d{1,3})\s*(?:marks?|points?)\s*[\])]|\[\s*(\d{1,2})\s*\](?=[\s*_]*(?:\n|$))/gi)].map((m) => Number(m[1] ?? m[2])).filter(Boolean);
  const [first, ...rest] = all;
  return rest.length && first === sum(rest) ? first : sum(all);
}

const lowest = (q) => q.question.map((p) => p.page * 10000 + p.rect[1]).sort((a, b) => a - b)[0] || 0;
const within = (a, b) => a.file === b.file && a.page === b.page && a.rect.every((n, i) => (i < 2 ? n >= b.rect[i] - 2 : n <= b.rect[i] + 2));

// The paper as numbered questions: [{ number, name, of, crops, parts: [{ q, sub, only, of }] }]. `textOf(q)` gives a question's words.
// A part is what is marked at once. Parts that were cut out as one picture show it once.
export async function numbered(paper, textOf) {
  const list = new Map();
  for (const { q, sub } of paper.questions) {
    const said = read(q.source);
    const key = said.number ?? q.id;
    if (!list.has(key)) list.set(key, { number: said.number, name: said.number ? `Question ${said.number}` : q.source, parts: [] });
    list.get(key).parts.push({ q, sub, only: said.parts, of: said.worth || marksIn((await textOf(q)).question) });
  }
  const order = (a, b) => a.only.localeCompare(b.only, 'en', { numeric: true }) || lowest(a.q) - lowest(b.q);
  const out = [...list.values()];
  for (const one of out) {
    one.parts.sort(order);
    const all = one.parts.flatMap((p) => p.q.question);
    const kept = all.filter((a, i) => !all.some((b, k) => k !== i && within(a, b) && (!within(b, a) || k < i)));
    one.crops = kept.sort((a, b) => a.page - b.page || a.rect[1] - b.rect[1]);
    // A question whose marks aren't said counts as much as any other.
    for (const p of one.parts) p.of ||= 10;
    one.of = one.parts.reduce((sum, p) => sum + p.of, 0);
  }
  return out.sort((a, b) => String(a.number ?? '').localeCompare(String(b.number ?? ''), 'en', { numeric: true }) || lowest(a.parts[0].q) - lowest(b.parts[0].q));
}

const NUMBERS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, both: 2 };
const SAID = `\\d+|${Object.keys(NUMBERS).join('|')}`;
const value = (word) => NUMBERS[word.toLowerCase()] ?? Number(word);

// What the front of a paper says: how many minutes there are, and how many questions to answer. Null for what it doesn't say.
export function rubric(text) {
  const words = text.replace(/½/g, '.5').replace(/[*_]/g, '').replace(/\s+/g, ' ');
  // Time for reading comes before the time to write in, and isn't part of it.
  const writing = words.replace(new RegExp(`(?:plus|and|\\+)\\s+(?:${SAID})\\s*(?:\\(\\d+\\)\\s*)?min(?:ute)?s?\\s+(?:of\\s+)?reading`, 'gi'), ' ');
  const time = new RegExp(`\\b((?:${SAID})(?:\\s*\\.\\s*\\d+)?)\\s*(?:\\(\\d+\\)\\s*)?(?:hours?|hrs?)\\b(?:\\s*(?:and|,)?\\s*(${SAID})\\s*(?:\\(\\d+\\)\\s*)?min)?|\\b(${SAID}|\\w+ \\(\\d+\\))\\s*(?:\\(\\d+\\)\\s*)?min(?:ute)?s?\\b(?!\\s+(?:of\\s+)?(?:reading|before|early))`, 'i').exec(writing);
  const minutes = !time ? null : time[1] ? Math.round(value(time[1].replace(/\s/g, '')) * 60) + (time[2] ? value(time[2]) : 0) : value(/\((\d+)\)/.exec(time[3])?.[1] || time[3]);
  const rule = /\banswer\s(?=[^.]{0,80}\bquestions?\b)[^.]*/i.exec(words)?.[0] || '';
  const counts = /\ball\b/i.test(rule) ? [] : [...rule.matchAll(new RegExp(`\\b(${SAID})\\b(?=\\s+(?:of\\s+the\\s+)?(?:\\w+\\s+)?questions?\\b)`, 'gi'))].map((m) => value(m[1]));
  // "ONE question from Section A and TWO questions from Section B"
  const answer = counts.reduce((a, b) => a + b, 0) || null;
  return { minutes: minutes >= 10 && minutes <= 360 ? minutes : null, answer, rule: answer ? rule.trim() : '' };
}

// The marks of a sitting: { got, of, counted }. When a paper says how many questions to answer, only the first that many that were
// answered count, as on the day, and an answer that is missing counts as one with no marks.
export function total(questions, marks, answer) {
  const tried = questions.filter((n) => n.parts.some((p) => marks[p.q.id]?.tried));
  const most = answer && answer < questions.length ? answer : questions.length;
  const counted = [...tried, ...questions.filter((n) => !tried.includes(n))].slice(0, most);
  const all = counted.flatMap((n) => n.parts);
  return { got: all.reduce((sum, p) => sum + (marks[p.q.id]?.got || 0), 0), of: all.reduce((sum, p) => sum + p.of, 0), counted };
}

// Where the marks went, by topic, the most costly first: [{ topic, got, of, lost, subs }].
export function lostBy(questions, marks) {
  const topics = new Map();
  for (const { q, sub, of } of questions.flatMap((n) => n.parts)) {
    if (marks[q.id]?.got === undefined) continue;
    if (!topics.has(sub.topic)) topics.set(sub.topic, { topic: sub.topic, got: 0, of: 0, subs: new Map() });
    const t = topics.get(sub.topic);
    t.got += marks[q.id].got;
    t.of += of;
    t.subs.set(sub, (t.subs.get(sub) || 0) + of - marks[q.id].got);
  }
  return [...topics.values()].map((t) => ({ ...t, lost: t.of - t.got, subs: [...t.subs].filter(([, lost]) => lost).sort((a, b) => b[1] - a[1]).map(([sub]) => sub) })).sort((a, b) => b.lost - a.lost);
}
