// Checks every module file: the shape, unique ids, and (when the course files are here) that every page exists.
//   npm run check
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validDate } from '../app/js/dates.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export function problems(mod, pagesOf = () => null) {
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
      }
    }
  }
  for (const folder of mod.files) for (const f of folder.files) page(f.file, 1, folder.name);
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const assets = process.env.NOODLE_ASSETS || path.join(root, 'assets');
  const here = fs.existsSync(assets);
  const counts = new Map();
  const read = (id) => JSON.parse(fs.readFileSync(path.join(root, 'modules', `${id}.json`), 'utf8'));
  const mods = read('index').map(read);
  if (here) {
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const files = new Set(JSON.stringify(mods).match(/"file":"[^"]+"/g).map((m) => JSON.parse(`{${m}}`).file));
    for (const file of files) {
      const full = path.join(assets, file);
      if (!fs.existsSync(full)) { counts.set(file, 0); continue; }
      const loading = getDocument({ data: new Uint8Array(fs.readFileSync(full)), verbosity: 0 });
      const doc = await loading.promise;
      counts.set(file, doc.numPages);
      await loading.destroy();
    }
  }
  const found = mods.flatMap((m) => problems(m, (f) => (here ? counts.get(f) : null)));
  console.log(found.length ? found.join('\n') : `${mods.length} modules are fine${here ? `, and all ${counts.size} files are there` : ' (course files not checked)'}`);
  process.exit(found.length ? 1 : 0);
}
