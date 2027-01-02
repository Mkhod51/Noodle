// Cuts the work of setting up a module into parts an AI can do one at a time, and turns each reply into
// what the module gains. Every way of using an AI goes through here, so they all get the same instructions
// and the same checks. Nothing here touches the screen or the disk.
import { parseQuiz } from '../quiz.js';
import { saying } from './code.js';
import { guessKind, groupFiles, looksDue, sheetFor, titleOf, withSolutions } from './kinds.js';
import { cropArea, cropLines } from './crop.js';
import { areaOf, isNone, ranges, readReply } from './reply.js';

const two = (n) => String(n).padStart(2, '0');
const subsOf = (mod) => mod.topics.flatMap((t) => t.subtopics.map((s) => ({ ...s, topic: t })));
const real = (mod) => subsOf(mod).filter((s) => !s.topic.basic);
const slug = (text) => text.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;

export const emptySetup = () => ({ files: {}, checks: [] });

// ---------- What a new file gives before any AI has seen it ----------

// Puts files into a module: one topic for each lecture file, so there is something to study straight away. `start` is what
// a file's first page says, when it could be read.
export function addFiles(mod, setup, files) {
  const fresh = files.filter(({ file }) => !setup.files[file]);
  for (const { file, pages } of fresh) setup.files[file] = { kind: 'other', pages };
  // Twice, because what a file with solutions is depends on which sheets there are.
  for (let round = 0; round < 2; round += 1) for (const { file, from = file, start } of fresh) sortFile(setup, file, from, start);
  return arrange(mod, setup);
}

// Works out what a file is for. Work that sounds assessed starts as still to hand in, and the student can untick it.
export function sortFile(setup, file, from, start) {
  const f = setup.files[file];
  f.kind = guessKind(from, f.pages, start);
  // Nobody has the questions on their own, so they are read from the file that has both.
  const less = f.kind === 'solutions' && !pairOf(setup, file) && withSolutions(from);
  const kind = less && guessKind(less, f.pages, start);
  if (['sheet', 'paper'].includes(kind)) f.kind = kind;
  delete f.due;
  if (f.kind === 'sheet' && !less && looksDue(from, start)) f.due = true;
}

// Brings the module in line with what each file is for.
export function arrange(mod, setup) {
  mod.files = groupFiles(mod.files, setup);
  const wanted = Object.entries(setup.files).filter(([, f]) => f.kind === 'notes' && (f.read || 0) < f.pages).map(([file]) => file);
  mod.topics = mod.topics.filter((t) => !t.basic || wanted.includes(t.basic));
  const missing = wanted.filter((file) => !mod.topics.some((t) => t.basic === file) && !(setup.files[file].read > 0));
  for (const file of missing.sort((a, b) => titleOf(a).localeCompare(titleOf(b), 'en', { numeric: true }))) {
    const id = freeId(`b-${slug(titleOf(file)) || 'notes'}`, mod.topics.map((t) => t.id));
    mod.topics.push({ id, name: titleOf(file), basic: file, subtopics: [{ id: `${id}-1`, name: titleOf(file), goal: '', notes: [{ file, pages: [1, setup.files[file].pages] }], textbook: [], questions: [] }] });
  }
  return { mod, setup };
}

function freeId(want, taken) {
  let id = want;
  for (let n = 2; taken.includes(id); n += 1) id = `${want}-${n}`;
  return id;
}

// ---------- What is left to do ----------

const inOrder = (setup, kinds) => Object.entries(setup.files).filter(([, f]) => kinds.includes(f.kind)).map(([file, f]) => ({ file, ...f }))
  .sort((a, b) => titleOf(a.file).localeCompare(titleOf(b.file), 'en', { numeric: true }));

// Which sheet a solutions file is for: the student's choice, or the closest name.
export function pairOf(setup, file) {
  const f = setup.files[file];
  if (f.of !== undefined) return setup.files[f.of] ? f.of : null;
  return sheetFor(file, inOrder(setup, ['sheet', 'paper']).map((s) => s.file));
}

export function progressOf(mod, setup) {
  const list = Object.entries(setup.files).filter(([, f]) => f.kind !== 'other').map(([file, f]) => ({ file, ...f }));
  const left = (f) => {
    if (f.kind === 'solutions') return !pairOf(setup, f.file) || setup.files[pairOf(setup, f.file)].due ? 0 : f.pages - (f.read || 0);
    return f.pages - (f.read || 0);
  };
  const total = list.reduce((n, f) => n + f.pages, 0);
  const todo = list.reduce((n, f) => n + left(f), 0);
  const waiting = questionsWithout(mod, setup).length;
  return { percent: total ? Math.min(waiting ? 99 : 100, Math.floor((100 * (total - todo)) / total)) : 100, done: !todo && !waiting, files: Object.fromEntries(list.map((f) => [f.file, left(f) === 0])) };
}

const questionsWithout = (mod, setup) => subsOf(mod).flatMap((s) => s.questions).filter((q) => q.unanswered && !setup.files[q.question[0].file]?.due);

// A few letters that tie a reply to the part it answers.
export function codeOf(id) {
  let n = 2166136261;
  for (const c of id) n = Math.imul(n ^ c.charCodeAt(0), 16777619);
  return (n >>> 0).toString(36).padStart(4, '0').slice(-4);
}

// The next part, or null when all is done. `size` is roughly how many characters of the files go in one part.
export async function nextStep(mod, setup, { page, starts, size }) {
  const step = await findStep(mod, setup, { page, starts, size });
  return step && { ...step, code: codeOf(step.id) };
}

async function findStep(mod, setup, tools) {
  const notes = inOrder(setup, ['notes']);
  const books = inOrder(setup, ['textbook']);
  // With no lecture notes, the textbook is what the topics are made from.
  const course = notes.length || real(mod).length ? notes : books;
  const unread = course.filter((f) => (f.read || 0) < f.pages);
  if (unread.length) return notesStep(mod, unread, tools);
  const sheets = inOrder(setup, ['sheet', 'paper']);
  if (course !== books) {
    const book = books.find((f) => (f.read || 0) < f.pages);
    if (book && real(mod).length) return bookStep(mod, book, tools);
  }
  const sheet = sheets.find((f) => (f.read || 0) < f.pages);
  if (sheet && real(mod).length) return sheetStep(mod, setup, sheet, tools);
  for (const s of inOrder(setup, ['solutions'])) {
    const of = pairOf(setup, s.file);
    if (of && !setup.files[of].due && (s.read || 0) < s.pages) return solutionsStep(mod, s, of, tools);
  }
  const waiting = questionsWithout(mod, setup);
  if (!waiting.length) return null;
  // From one file at a time, because two sheets can both have a question 1.
  const { file } = waiting[0].question[0];
  const questions = waiting.filter((q) => q.question[0].file === file).slice(0, 8);
  return { id: `answers ${questions.map((q) => q.id)}`, type: 'answers', title: `Answers for ${titleOf(file)}`, questions, parts: [] };
}

// Reads pages from `from` on until `room` characters are used. Always at least one page.
async function take(file, from, pages, room, page) {
  const got = [];
  let used = 0;
  for (let n = from; n <= pages; n += 1) {
    const p = await page(file, n);
    const long = p.lines.reduce((sum, l) => sum + l.text.length + 6, 20);
    if (got.length && (used + long > room || got.length >= 60)) break;
    got.push({ n, lines: p.lines, bare: p.lines.reduce((s, l) => s + l.text.trim().length, 0) < 25 });
    used += long;
  }
  return { got, used };
}

async function notesStep(mod, unread, { page, size }) {
  const parts = [];
  let room = size;
  for (const f of unread) {
    const from = (f.read || 0) + 1;
    const { got, used } = await take(f.file, from, f.pages, room, page);
    const whole = got.at(-1).n === f.pages;
    // Another file only joins in when all of it fits.
    if (parts.length && (used > room || !whole)) break;
    parts.push({ label: `F${parts.length + 1}`, file: f.file, from, to: got.at(-1).n, of: f.pages, pages: got });
    room -= used;
    if (!whole || size === Infinity || room < size / 4 || parts.length === 6) break;
  }
  return { id: `notes ${parts.map((p) => `${p.file} ${p.from}-${p.to}`).join(', ')}`, type: 'notes', title: `Topics in ${parts.map((p) => titleOf(p.file)).join(', ')}`, parts };
}

async function bookStep(mod, f, { starts, size }) {
  const from = (f.read || 0) + 1;
  const all = await starts(f.file);
  let used = 0;
  const lines = [];
  let to = f.pages;
  for (const s of all.filter((x) => x.page >= from)) {
    if (used > size) { to = s.page - 1; break; }
    lines.push(s);
    used += s.text.length + 16;
  }
  return { id: `textbook ${f.file} ${from}-${to}`, type: 'textbook', title: `Textbook pages in ${titleOf(f.file)}`, parts: [{ label: 'F1', file: f.file, from, to: Math.max(to, from), of: f.pages, starts: lines }] };
}

const number = (letter, got) => got.flatMap((p) => p.lines.map((l) => ({ ...l, page: p.n }))).map((l, i) => ({ ...l, label: `${letter}${i + 1}`, i: i + 1 }));

async function sheetStep(mod, setup, f, { page, size }) {
  const from = (f.read || 0) + 1;
  const { got, used } = await take(f.file, from, f.pages, size, page);
  const to = got.at(-1).n;
  // The page after lets a question that runs over the edge be finished.
  const extra = to < f.pages ? (await take(f.file, to + 1, to + 1, Infinity, page)).got : [];
  const q = number('Q', [...got, ...extra]);
  const parts = [{ label: 'Q', file: f.file, from, to, of: f.pages, pages: [...got, ...extra], lines: q, ends: q.filter((l) => l.page <= to).length }];
  const solutions = f.due ? null : inOrder(setup, ['solutions']).find((s) => pairOf(setup, s.file) === f.file && !s.read);
  let hold = f.due ? 'due' : null;
  if (solutions) hold = 'later';
  if (solutions && from === 1 && to === f.pages) {
    const s = await take(solutions.file, 1, solutions.pages, size * 1.5 - used, page);
    if (s.got.at(-1).n === solutions.pages && s.used + used <= size * 1.5) parts.push({ label: 'S', file: solutions.file, from: 1, to: solutions.pages, of: solutions.pages, pages: s.got, lines: number('S', s.got) });
  }
  if (parts[1]) hold = null;
  return { id: `questions ${f.file} ${from}-${to}${parts[1] ? ` with ${parts[1].file}` : ''}${hold ? ` ${hold}` : ''}`, type: 'questions', hold, title: `Questions in ${titleOf(f.file)}${from > 1 || to < f.pages ? `, pages ${from} to ${to}` : ''}`, parts };
}

async function solutionsStep(mod, s, of, { page, size }) {
  const from = (s.read || 0) + 1;
  const { got } = await take(s.file, from, s.pages, size, page);
  const to = got.at(-1).n;
  const extra = to < s.pages ? (await take(s.file, to + 1, to + 1, Infinity, page)).got : [];
  const lines = number('S', [...got, ...extra]);
  const questions = subsOf(mod).flatMap((x) => x.questions).filter((q) => q.question[0].file === of);
  return { id: `solutions ${s.file} ${from}-${to}`, type: 'solutions', title: `Solutions to ${titleOf(of)}`, questions, parts: [{ label: 'S', file: s.file, from, to, of: s.pages, pages: [...got, ...extra], lines, ends: lines.filter((l) => l.page <= to).length }] };
}

// ---------- What the AI is told ----------

export function readGuide(text) {
  const parts = {};
  for (const m of text.matchAll(/<!-- part: ([a-z ]+) -->\n([\s\S]*?)\n<!-- end -->/g)) parts[m[1]] = m[2].trim();
  return parts;
}

const listSubs = (mod) => mod.topics.filter((t) => !t.basic).map((t) => `${t.id} ${t.name}\n${t.subtopics.map((s) => `  ${s.id} ${s.name}`).join('\n')}`).join('\n');

// `textOf` gives a question's words, for parts about questions that are already in the module.
export async function promptFor(step, mod, guide, textOf = () => '') {
  const g = readGuide(guide);
  const out = [g.about, g.always, g[step.type]];
  if (step.hold) out.push(g[step.hold]);
  out.push(g[`example ${step.type}`], `MODULE: ${mod.code} ${mod.name}`);
  if (step.type === 'notes') {
    const so = listSubs(mod);
    out.push(`TOPICS SO FAR\n${so || 'None yet.'}`);
  }
  if (step.type === 'textbook' || step.type === 'questions') out.push(`SUBTOPICS\n${listSubs(mod)}`);
  if (step.questions) {
    const rows = [];
    for (const q of step.questions) rows.push(`QUESTION ${q.number}\n${(await textOf(q)).slice(0, step.type === 'answers' ? 6000 : 300)}`);
    out.push(`QUESTIONS\n\n${rows.join('\n\n')}`);
  }
  for (const p of step.parts) out.push(partText(step, p));
  out.push(`YOUR REPLY\nOne code block. Its first line is\nREPLY: ${step.code}\nand its last line is\nEND`);
  return out.filter(Boolean).join('\n\n');
}

function partText(step, p) {
  const name = p.file.split('/').at(-1);
  if (p.starts) return `FILE ${p.label}: ${name}, pages ${p.from} to ${p.to} of ${p.of}\n${p.starts.map((s) => `[${p.label} page ${s.page}] ${s.text}`).join('\n')}`;
  const title = p.label === 'Q' ? 'QUESTIONS FILE' : p.label === 'S' ? 'SOLUTIONS FILE' : `FILE ${p.label}`;
  const body = [];
  let i = 0;
  p.pages.forEach((page, at) => {
    if (page.n === p.to + 1) body.push('NEXT PAGE (only to finish the last one)');
    body.push(p.lines ? `[page ${page.n}]` : `[${p.label} page ${page.n}]`);
    if (page.bare) body.push('(This page is a picture with hardly any text. Look at the page itself.)');
    for (const l of page.lines) { i += 1; body.push(p.lines ? `${p.label}${i}| ${saying(l)}` : saying(l)); }
    if (at < p.pages.length - 1) body.push('');
  });
  return `${title}: ${name}, pages ${p.from} to ${p.to} of ${p.of}\n${body.join('\n')}`;
}

// Pages worth sending as pictures: always the ones with no text, and for questions every page, because of formulas and figures.
export const picturesFor = (step, most = 12) => step.parts.flatMap((p) => (p.pages || []).filter((x) => x.bare || step.type === 'questions' || step.type === 'solutions').map((x) => ({ file: p.file, page: x.n, bare: x.bare })))
  .sort((a, b) => Number(b.bare) - Number(a.bare)).slice(0, most);

// ---------- Checking a reply and using it ----------

// Gives { problems } to send back to the AI, or { mod, setup, texts, carry }: the module with the reply in it,
// the files to write, and which old subtopics became which new ones.
export async function useReply(step, reply, mod, setup, { page, ink, maths, fewer = false }) {
  const items = readReply(reply);
  const problems = [];
  const say = (text) => problems.push(text);
  const first = items.find((x) => x.key === 'REPLY');
  if (!first) return { problems: [`The reply must be one code block that starts with the line "REPLY: ${step.code}".`] };
  if (first.value.replace(/[^a-z0-9]/gi, '').toLowerCase() !== step.code) return { problems: [`This reply is for a different part. The one wanted now starts with "REPLY: ${step.code}".`] };
  if (items.at(-1).key !== 'END') say('The reply stops before its END line, so some of it is missing. Send the whole reply again, all the way to END.');
  const checks = items.filter((x) => x.key === 'CHECK' && x.value).map((x) => ({ where: step.title, text: x.value }));
  const next = { mod: structuredClone(mod), setup: structuredClone(setup), texts: {}, carry: [] };
  const context = { step, items: items.filter((x) => !['REPLY', 'CHECK', 'END'].includes(x.key)), next, say, page, ink, maths, fewer };
  await { notes: useNotes, textbook: useBook, questions: useQuestions, solutions: useSolutions, answers: useAnswers }[step.type](context);
  if (problems.length) return { problems };
  next.setup.checks = [...(next.setup.checks || []), ...checks];
  for (const p of step.parts) next.setup.files[p.file].read = p.to;
  arrange(next.mod, next.setup);
  return next;
}

const mathsIn = ({ maths, say }, text, where) => { for (const p of maths(text)) say(`${where}: ${p}`); };

function pagesOf({ step, say }, value, where) {
  const m = /^\s*(F\d+)\s*[:,]?\s*(?:pages?\s*)?(.*)$/i.exec(value) || (step.parts.length === 1 && [null, 'F1', value]);
  const part = m && step.parts.find((p) => p.label === m[1].toUpperCase());
  const list = part && ranges(m[2].replace(/pages?/gi, ''));
  if (!list) { say(`${where}: "${value}" should look like "F1 3-6".`); return []; }
  return list.filter(([a, b]) => {
    if (a >= part.from && b <= part.to) return true;
    say(`${where}: ${part.label} ${a}-${b} is outside the pages given, which are ${part.from} to ${part.to}.`);
    return false;
  }).map((pages) => ({ file: part.file, pages, part }));
}

async function useNotes(c) {
  const { step, items, next, say } = c;
  const covered = new Map(step.parts.map((p) => [p.label, new Set()]));
  const cover = (list) => { for (const { part, pages: [a, b] } of list) for (let n = a; n <= b; n += 1) covered.get(part.label).add(n); };
  const topics = [];
  let sub = null;
  for (const { key, value } of items) {
    if (key === 'TOPIC') { sub = null; topics.push({ name: value, subtopics: [] }); if (!value) say('A TOPIC has no name.'); }
    else if (key === 'SUBTOPIC') {
      sub = { name: value, goal: '', notes: [], quiz: null };
      if (!value) say('A SUBTOPIC has no name.');
      if (topics.length) topics.at(-1).subtopics.push(sub); else say(`The subtopic "${value}" comes before any TOPIC line.`);
    } else if (key === 'SKIP') cover(pagesOf(c, value.replace(/\(.*\)\s*$/, ''), 'SKIP'));
    else if (!sub) say(`${key} comes before any SUBTOPIC line.`);
    else if (key === 'GOAL') sub.goal = value;
    else if (key === 'PAGES') { const got = pagesOf(c, value, `Subtopic "${sub.name}"`); cover(got); sub.notes.push(...got); }
    else if (key === 'QUIZ') sub.quiz = value;
    else say(`Subtopic "${sub.name}": ${key} doesn't belong in this part.`);
  }
  const bareAll = step.parts.every((p) => p.pages.every((x) => x.bare));
  if (!topics.length && ![...covered.values()].some((s) => s.size)) say('There is no TOPIC in the reply.');
  for (const t of topics) {
    if (!t.subtopics.length) say(`The topic "${t.name}" has no SUBTOPIC.`);
    for (const s of t.subtopics) {
      const where = `Subtopic "${s.name}"`;
      if (!s.goal) say(`${where} has no GOAL.`);
      if (!s.notes.length) say(`${where} has no PAGES.`);
      const long = s.notes.reduce((n, r) => n + r.pages[1] - r.pages[0] + 1, 0);
      if (long > 20) say(`${where} has ${long} pages. Split it into subtopics of 20 pages or fewer.`);
      if (s.quiz === null && !c.fewer) say(`${where} has no QUIZ.`); else if (s.quiz !== null) quizProblems(c, s.quiz, where);
    }
  }
  for (const p of step.parts) {
    const left = p.pages.map((x) => x.n).filter((n) => !covered.get(p.label).has(n));
    if (left.length) say(`${p.label} ${plural(left.length, 'page')} not used or skipped: ${left.join(', ')}. Add them to a subtopic, or write "SKIP: ${p.label} ${left[0]}" for pages with nothing to learn.`);
  }
  if (bareAll) next.setup.checks = [...(next.setup.checks || []), { where: step.title, text: 'These pages are pictures with no text in them, so compare the topics with the pages.' }];

  const made = new Map(step.parts.map((p) => [p.file, []]));
  for (const t of topics) {
    let topic = next.mod.topics.find((x) => !x.basic && x.id === t.name.trim().toLowerCase().split(/[\s,:]/)[0]);
    if (!topic) {
      if (/^t\d+$/i.test(t.name.trim())) { say(`There is no topic ${t.name}. Write a name for a new one.`); continue; }
      const top = Math.max(0, ...next.mod.topics.map((x) => Number(/^t(\d+)$/.exec(x.id)?.[1] || 0)));
      topic = { id: `t${two(top + 1)}`, name: t.name, subtopics: [] };
      const at = next.mod.topics.findIndex((x) => x.basic);
      next.mod.topics.splice(at < 0 ? next.mod.topics.length : at, 0, topic);
    }
    for (const s of t.subtopics) {
      const top = Math.max(0, ...topic.subtopics.map((x) => Number(/-(\d+)$/.exec(x.id)?.[1] || 0)));
      const id = `${topic.id}-${two(top + 1)}`;
      topic.subtopics.push({ id, name: s.name, goal: s.goal, notes: s.notes.map(({ file, pages }) => ({ file, pages })), textbook: [], questions: [] });
      if (s.quiz) next.texts[`quiz/${id}.md`] = `${s.quiz}\n`;
      for (const { file } of s.notes) made.get(file).push(id);
    }
  }
  // Ticks on a file's stand-in topic move to what replaces it, once all of the file is read.
  for (const p of step.parts) {
    const old = next.mod.topics.find((t) => t.basic === p.file)?.subtopics[0].id;
    if (!old) continue;
    const { file } = p;
    if (p.to === p.of) next.carry.push({ from: old, to: subsOf(next.mod).filter((s) => !s.topic.basic && s.notes.some((r) => r.file === file)).map((s) => s.id) });
  }
}

function quizProblems(c, text, where) {
  const quiz = parseQuiz(text);
  if (quiz.length !== 3 && !(c.fewer && quiz.length < 3)) c.say(`${where}: the quiz has ${plural(quiz.length, 'question')}, not three. Each starts with "? ".`);
  quiz.forEach((q, i) => {
    const at = `${where}, quiz question ${i + 1}`;
    if (!q.ask) c.say(`${at} has no question after the "?".`);
    const right = q.choices.filter((x) => x.right).length;
    if (right !== 1) c.say(`${at} has ${right} right choices marked "+". It needs exactly one.`);
    if (q.choices.length < 3 || q.choices.length > 5) c.say(`${at} has ${plural(q.choices.length, 'choice')}. It needs one "+" and three "-".`);
    if (new Set(q.choices.map((x) => x.text)).size !== q.choices.length) c.say(`${at} has the same choice twice.`);
    if (!q.why) c.say(`${at} has no "=" line saying why.`);
    for (const part of [q.ask, q.why, ...q.choices.map((x) => x.text)]) mathsIn(c, part, at);
  });
}

async function useBook(c) {
  const { items, next, say } = c;
  let sub = null;
  for (const { key, value } of items) {
    if (key === 'SKIP') continue;
    if (key === 'SUBTOPIC') sub = findSub(c, value);
    else if (key !== 'PAGES') say(`${key} doesn't belong in this part.`);
    else if (sub) {
      for (const { file, pages } of pagesOf(c, value, `Subtopic ${sub.id}`)) {
        if (pages[1] - pages[0] >= 30) say(`Subtopic ${sub.id}: ${pages.join('-')} is more than 30 pages. Choose the pages that explain it best.`);
        sub.textbook.push({ file, pages });
      }
    }
  }
  if (!items.length) say('The reply is empty. If the book covers none of the subtopics here, write "SKIP: all".');
  return next;
}

function findSub({ next, say }, value, where = 'SUBTOPIC') {
  const id = /[tb][\w-]*-\d+/i.exec(value)?.[0].toLowerCase();
  const found = id && next.mod.topics.filter((t) => !t.basic).flatMap((t) => t.subtopics).find((s) => s.id.toLowerCase() === id);
  if (!found) say(`${where}: "${value}" is not one of the ids under SUBTOPICS, such as t01-02.`);
  return found || null;
}

// Gathers the pieces of each question. Repeated LINES or AREA lines add up.
function gather({ items, say }, allowed) {
  const list = [];
  const skips = [];
  for (const { key, value } of items) {
    if (key === 'SKIP') skips.push(value);
    else if (key === 'QUESTION') list.push({ number: value.replace(/^(question|q)\s*/i, '').replace(/[.:)]+$/, '').trim() || value, LINES: [], AREA: [], SOLUTION: [], 'SOLUTION AREA': [] });
    else if (!list.length) say(`${key} comes before any QUESTION line.`);
    else if (!allowed.includes(key)) say(`Question ${list.at(-1).number}: ${key} doesn't belong in this part.`);
    else if (Array.isArray(list.at(-1)[key])) list.at(-1)[key].push(value);
    else if (list.at(-1)[key]) say(`Question ${list.at(-1).number} has ${key} twice.`);
    else list.at(-1)[key] = value;
  }
  return { list, skips };
}

// The lines a value such as "Q12-Q19" means, checked against the ones there are.
function linesOf({ say }, part, value, where) {
  const list = ranges(value, part.label);
  if (!list) { say(`${where}: "${value}" should look like "${part.label}12-${part.label}19".`); return []; }
  const max = part.lines.length;
  return list.flatMap(([a, b]) => {
    if (a < 1 || b > max) { say(`${where}: ${part.label}${a}-${part.label}${b} is outside the lines given, which are ${part.label}1 to ${part.label}${max}.`); return []; }
    return part.lines.slice(a - 1, b);
  });
}

async function cut(c, part, { lines, areas }, where) {
  const { page, ink, say } = c;
  const out = [];
  for (const value of areas) {
    const area = areaOf(value);
    if (!area || !part.pages.some((p) => p.n === area.page)) say(`${where}: "${value}" should look like "page ${part.from}, 20-45", with a page from ${part.from} to ${part.to}.`);
    else out.push(await cropArea({ file: part.file, area, page, ink }));
  }
  if (lines.length) out.push(...await cropLines({ file: part.file, lines, page, ink }));
  return out;
}

const STARTS = /^\s*(?:(?:question|problem|exercise|q)\s*\.?\s*)?[A-Z]?\d{1,2}(?:\.\d{1,2})?\s*[.):](?!\d)\s*\S|^\s*(?:question|problem|exercise)\s+[A-Z]?\d/i;

const clean = (text) => text.replace(/^# (Question|Official answer|Answer)\s*$/gm, '**$1**').trim();
const written = ({ text, official, answer }) => `${[['Question', text], ['Official answer', official], ['Answer', answer]].filter(([, t]) => t).map(([name, t]) => `# ${name}\n\n${clean(t)}`).join('\n\n')}\n`;

async function useQuestions(c) {
  const { step, next, say } = c;
  const [sheet, solutions] = step.parts;
  const { list, skips } = gather(c, ['SUBTOPIC', 'LINES', 'AREA', 'SOLUTION', 'SOLUTION AREA', 'TEXT', 'OFFICIAL', 'ANSWER']);
  const used = new Map();
  const seen = new Set();
  const taken = new Set(subsOf(next.mod).flatMap((s) => s.questions.map((q) => q.id)));
  for (const q of list) {
    const where = `Question ${q.number}`;
    if (seen.has(q.number.toLowerCase())) say(`${where} is there twice. Keep all of its parts in one QUESTION.`);
    seen.add(q.number.toLowerCase());
    const sub = q.SUBTOPIC ? findSub(c, q.SUBTOPIC, where) : (say(`${where} has no SUBTOPIC.`), null);
    const lines = q.LINES.filter((v) => !isNone(v)).flatMap((v) => linesOf(c, sheet, v, where));
    if (!lines.length && !q.AREA.length) say(`${where} has no LINES.`);
    if (lines.length && lines[0].i > sheet.ends) { say(`${where} starts after NEXT PAGE, so leave it out. It is in the next part.`); continue; }
    for (const l of lines) { if (used.has(l.i) && used.get(l.i) !== q.number) say(`Line Q${l.i} is in both question ${used.get(l.i)} and question ${q.number}.`); used.set(l.i, q.number); }
    if (!q.TEXT) say(`${where} has no TEXT.`); else mathsIn(c, q.TEXT, `${where}, TEXT`);
    let answer = [];
    if (step.hold) {
      if (q.OFFICIAL || q.ANSWER) say(`${where}: leave out OFFICIAL and ANSWER in this part.${step.hold === 'due' ? ' This work still counts towards the mark.' : ''}`);
    } else {
      const given = q.SOLUTION.filter((v) => !isNone(v));
      // A solution can also be in the questions file itself.
      const from = (v) => (/^\s*Q/i.test(v) || !solutions ? sheet : solutions);
      for (const v of given) answer.push(...await cut(c, from(v), { lines: linesOf(c, from(v), v, `${where}, SOLUTION`), areas: [] }, where));
      if (given.length) for (const l of given.filter((v) => from(v) === sheet).flatMap((v) => linesOf({ say() {} }, sheet, v, where))) used.set(l.i, `${q.number} solution`);
      for (const v of q['SOLUTION AREA'].filter((x) => !isNone(x))) answer.push(...await cut(c, solutions || sheet, { lines: [], areas: [v] }, `${where}, SOLUTION AREA`));
      if (answer.length && !q.OFFICIAL) say(`${where} has a SOLUTION, so it needs OFFICIAL with that solution typed out.`);
      if (!answer.length && q.OFFICIAL && !given.length) say(`${where} has OFFICIAL but no SOLUTION lines. Say which lines it is in, or move your own answer to ANSWER.`);
      if (!answer.length && !q.OFFICIAL && !q.ANSWER) say(`${where} has no ANSWER.`);
      if (q.OFFICIAL) mathsIn(c, q.OFFICIAL, `${where}, OFFICIAL`);
      if (q.ANSWER) mathsIn(c, q.ANSWER, `${where}, ANSWER`);
    }
    const question = await cut(c, sheet, { lines, areas: q.AREA }, where);
    if (!sub || !question.length) continue;
    const id = freeId(`${slug(titleOf(sheet.file)).slice(0, 40) || 'sheet'}-${slug(q.number) || 'q'}`, [...taken]);
    taken.add(id);
    sub.questions.push({ id, number: q.number, source: `${titleOf(sheet.file)}, question ${q.number}`, question, ...(answer.length && { answer }), ...(step.hold && { unanswered: true }) });
    next.texts[`questions/${id}.md`] = written({ text: q.TEXT, official: q.OFFICIAL, answer: q.ANSWER });
  }
  for (const v of skips) if (!/^all\b/i.test(v)) for (const l of linesOf(c, sheet, v.replace(/\(.*\)\s*$/, ''), 'SKIP')) if (!used.has(l.i)) used.set(l.i, 'skip');
  const all = skips.some((v) => /^all\b/i.test(v));
  if (!list.length && !all && !skips.length) say('There is no QUESTION in the reply. If this file really has none, write "SKIP: all".');
  if (!all) missed(sheet, used, say);
}

// Lines nobody mentioned. One that looks like the start of a question, or a run of them, was probably forgotten.
function missed(sheet, used, say) {
  const free = sheet.lines.filter((l) => l.i <= sheet.ends && !used.has(l.i) && l.text.trim());
  const runs = [];
  for (const l of free) { if (runs.at(-1)?.at(-1).i === l.i - 1) runs.at(-1).push(l); else runs.push([l]); }
  for (const run of runs) {
    if (run.length < 4 && !run.some((l) => STARTS.test(l.text))) continue;
    const at = run.length > 1 ? `Lines Q${run[0].i}-Q${run.at(-1).i} are` : `Line Q${run[0].i} is`;
    say(`${at} not in any question ("${run[0].text.trim().slice(0, 60)}"). Add the missing question, or its missing lines, or write "SKIP: Q${run[0].i}${run.length > 1 ? `-Q${run.at(-1).i}` : ''}" if it isn't one.`);
  }
}

const sameNumber = (a, b) => slug(String(a)) === slug(String(b));

function questionIn({ step, next, say }, q) {
  const known = step.questions.find((x) => sameNumber(x.number, q.number));
  if (!known) { say(`Question ${q.number} is not one of the numbers under QUESTIONS.`); return null; }
  return subsOf(next.mod).flatMap((s) => s.questions).find((x) => x.id === known.id);
}

async function useSolutions(c) {
  const { step, next, say } = c;
  const [part] = step.parts;
  const { list, skips } = gather(c, ['SOLUTION', 'SOLUTION AREA', 'OFFICIAL', 'ANSWER']);
  if (!list.length && !skips.length) say('There is no QUESTION in the reply. If none of them is solved here, write "SKIP: all".');
  for (const q of list) {
    const where = `Question ${q.number}`;
    const there = questionIn(c, q);
    const lines = q.SOLUTION.filter((v) => !isNone(v)).flatMap((v) => linesOf(c, part, v, where));
    const answer = await cut(c, part, { lines, areas: q['SOLUTION AREA'].filter((v) => !isNone(v)) }, where);
    if (!answer.length) say(`${where} has no SOLUTION lines.`);
    if (!q.OFFICIAL) say(`${where} has no OFFICIAL.`); else mathsIn(c, q.OFFICIAL, `${where}, OFFICIAL`);
    if (q.ANSWER) mathsIn(c, q.ANSWER, `${where}, ANSWER`);
    if (!there || !answer.length) continue;
    // A solution that ran over the edge of the last part is made whole here.
    there.answer = answer;
    delete there.unanswered;
    next.texts[`questions/${there.id}.md`] = { official: clean(q.OFFICIAL || ''), answer: clean(q.ANSWER || '') };
  }
}

async function useAnswers(c) {
  const { step, next, say } = c;
  const { list } = gather(c, ['ANSWER']);
  const done = new Set();
  const queue = [...step.questions];
  for (const q of list) {
    const at = queue.findIndex((x) => sameNumber(x.number, q.number));
    if (at < 0) { say(`Question ${q.number} is not one of the numbers under QUESTIONS.`); continue; }
    const [known] = queue.splice(at, 1);
    if (!q.ANSWER) { say(`Question ${q.number} has no ANSWER.`); continue; }
    mathsIn(c, q.ANSWER, `Question ${q.number}, ANSWER`);
    done.add(known.id);
    next.texts[`questions/${known.id}.md`] = { answer: clean(q.ANSWER) };
  }
  for (const q of queue) say(`Question ${q.number} has no ANSWER.`);
  for (const q of subsOf(next.mod).flatMap((s) => s.questions)) if (done.has(q.id)) delete q.unanswered;
}
