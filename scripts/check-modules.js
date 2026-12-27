// Checks every module file: the shape and unique ids and, when the course files are here,
// that every page exists, every question and quiz is complete and displays properly, and lectures are sound.
//   npm run check
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validDate } from '../app/js/dates.js';
import { lecturesFile } from '../app/js/lectures.js';
import { parseQuestion, toHtmlStrict } from '../app/js/markdown.js';
import { questionFile } from '../app/js/questions.js';
import { hasQuiz, parseQuiz, quizFile } from '../app/js/quiz.js';
import { assets, openPdf, root } from './lib/assets.js';

// What is wrong with a question's text file, if anything. text is null when the file is missing.
export function textProblems(text, official) {
  if (text === null) return ['has no text file'];
  const { question, official: typed, answer } = parseQuestion(text);
  const out = [];
  if (!question) out.push('has no "# Question" part, so it cannot be copied');
  if (!answer && !official) out.push('has no "# Answer" part');
  if (official && !typed) out.push('has no "# Official answer" part, so its answer cannot be copied');
  for (const [name, part] of [['question', question], ['official answer', typed], ['answer', answer]]) out.push(...mathsProblems(part, name));
  return out;
}

function mathsProblems(text, name) {
  const out = [];
  if ((text.replace(/\\\$/g, '').match(/\$/g) || []).length % 2) out.push(`has a $ without a partner in its ${name}`);
  try { toHtmlStrict(text); } catch (e) { out.push(`has maths that cannot be shown in its ${name}: ${e.message}`); }
  return out;
}

// What is wrong with a subtopic's quiz, if anything. text is null when the file is missing.
export function quizProblems(text) {
  if (text === null) return ['has no quiz'];
  const quiz = parseQuiz(text);
  return quiz.length ? quiz.flatMap((q, i) => {
    const out = [];
    if (q.choices.filter((c) => c.right).length !== 1) out.push('needs exactly one right choice');
    if (q.choices.length < 3 || q.choices.length > 5) out.push('needs three to five choices');
    if (new Set(q.choices.map((c) => c.text)).size !== q.choices.length) out.push('has the same choice twice');
    if (!q.why) out.push('does not say why');
    for (const part of [q.ask, q.why, ...q.choices.map((c) => c.text)]) out.push(...mathsProblems(part, 'text'));
    return out.map((what) => `quiz question ${i + 1} ${what}`);
  }) : ['has an empty quiz'];
}

const lessonLink = (url) => {
  try { const u = new URL(url); return u.protocol === 'https:' && u.host === 'echo360.org.uk' && u.pathname.startsWith('/lesson/'); } catch { return false; }
};

// What is wrong with a module's lectures.json, if anything. `exists` says whether a notes file is there.
export function lectureProblems(text, exists) {
  let lectures;
  try { lectures = JSON.parse(text).lectures; } catch { /* Said below. */ }
  if (!Array.isArray(lectures)) return ['lectures.json cannot be read'];
  const ids = new Set();
  return lectures.flatMap((l) => {
    const out = [];
    if (!l.id || ids.has(l.id)) out.push('has an id that is missing or used twice');
    ids.add(l.id);
    if (!validDate(l.date)) out.push('has a date that is not like 2026-10-05');
    if (!lessonLink(l.url)) out.push('has a url that is not an echo360.org.uk lesson');
    for (const file of l.notes || []) if (!exists(file)) out.push(`${file} is missing`);
    return out.map((what) => `lecture ${l.id}: ${what}`);
  });
}

export function problems(mod, pagesOf = () => null, textOf = null) {
  const out = [];
  const say = (where, what) => out.push(`${mod.id}: ${where}: ${what}`);
  const ids = new Set();
  const unique = (id, where) => { if (!id || ids.has(id)) say(where, `id "${id}" is missing or used twice`); ids.add(id); };
  const page = (file, n, where) => {
    const total = pagesOf(file);
    if (total === 0) say(where, `${file} is missing`);
    else if (!Number.isInteger(n) || n < 1 || (total && n > total)) say(where, `${file} has no page ${n}`);
  };
  const box = (r) => Array.isArray(r) && r.length === 4 && r[0] < r[2] && r[1] < r[3];

  for (const key of ['id', 'code', 'name']) if (!mod[key]) say('module', `no ${key}`);
  if (!validDate(mod.exam?.date)) say('module', 'exam.date must look like 2027-05-15');
  for (const topic of mod.topics) {
    unique(topic.id, topic.name);
    for (const sub of topic.subtopics) {
      unique(sub.id, sub.name);
      for (const range of [...sub.notes, ...sub.textbook]) {
        range.pages.forEach((n) => page(range.file, n, sub.name));
        if (range.pages[0] > range.pages[1]) say(sub.name, 'pages run backwards');
        if (range.box && !box(range.box)) say(sub.name, 'bad box');
      }
      for (const q of sub.questions) {
        if (!q.id || !q.source || !q.question.length) say(sub.name, `question ${q.id} is incomplete`);
        for (const part of [...q.question, ...(q.answer || [])]) {
          page(part.file, part.page, q.source);
          if (!box(part.rect)) say(q.source, 'bad rect');
        }
        if (textOf) for (const p of textProblems(textOf(questionFile(mod, q)), !!q.answer)) say(q.source, `${q.id} ${p}`);
      }
      if (textOf && hasQuiz(sub)) for (const p of quizProblems(textOf(quizFile(mod, sub)))) say(`${sub.id} ${sub.name}`, p);
    }
  }
  for (const folder of mod.files) {
    for (const f of folder.files) {
      page(f.file, 1, folder.name);
      for (const n of [...(f.contents || []), ...(f.index || [])]) page(f.file, n, f.name);
    }
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const here = !!assets;
  const counts = new Map();
  const read = (id) => JSON.parse(fs.readFileSync(path.join(root, 'modules', `${id}.json`), 'utf8'));
  const mods = read('index').map(read);
  if (here) {
    const files = new Set(JSON.stringify(mods).match(/"file":"[^"]+"/g).map((m) => JSON.parse(`{${m}}`).file));
    for (const file of files) {
      const full = path.join(assets, file);
      if (!fs.existsSync(full)) { counts.set(file, 0); continue; }
      const loading = await openPdf(file);
      const doc = await loading.promise;
      counts.set(file, doc.numPages);
      await loading.destroy();
    }
  }
  const textOf = (file) => { try { return fs.readFileSync(path.join(assets, file), 'utf8'); } catch { return null; } };
  const found = mods.flatMap((m) => problems(m, (f) => (here ? counts.get(f) : null), here ? textOf : null));
  const exists = (file) => fs.existsSync(path.join(assets, file));
  for (const m of here ? mods : []) {
    const text = textOf(lecturesFile(m));
    if (text !== null) found.push(...lectureProblems(text, exists).map((p) => `${m.id}: ${p}`));
  }
  console.log(found.length ? found.join('\n') : `${mods.length} modules are fine${here ? `, all ${counts.size} files are there, every question has its text and an answer, and every subtopic has a quiz` : ' (course files not checked)'}`);
  process.exit(found.length ? 1 : 0);
}
