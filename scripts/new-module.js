// Starts a module by hand, for one written in an editor: a module.json in its folder, with its PDFs listed.
// Most modules start with "Add a module" in the app instead.
//   npm run new-module -- CS258 "Database Systems"
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assets } from './lib/assets.js';

const title = (name) => name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim();

export function skeleton(code, name, files) {
  const folders = new Map();
  for (const file of files) {
    const parts = file.split('/');
    const folder = parts.length > 2 ? title(parts[1]) : /book/i.test(parts[1]) ? 'Textbook' : 'Files';
    if (!folders.has(folder)) folders.set(folder, []);
    folders.get(folder).push({ name: title(parts.at(-1)), file });
  }
  return {
    id: code.toLowerCase(),
    code,
    name,
    exam: { date: '2027-05-15', placeholder: true },
    topics: [{ id: 't01', name: 'First topic', subtopics: [{ id: 't01-01', name: 'First subtopic', goal: 'What you can do once this is learnt.', notes: [], textbook: [], questions: [] }] }],
    files: [...folders].map(([folder, list]) => ({ name: folder, files: list })),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [code, name] = process.argv.slice(2);
  if (!/^[A-Z]+\d+$/.test(code || '') || !name) { console.error('Use: npm run new-module -- CS258 "Database Systems"'); process.exit(1); }
  if (!assets) { console.error('No modules folder here. Set NOODLE_ASSETS to it.'); process.exit(1); }
  const folder = path.join(assets, code);
  const out = path.join(folder, 'module.json');
  if (fs.existsSync(out)) { console.error(`${out} is already there, so nothing was changed.`); process.exit(1); }
  fs.mkdirSync(folder, { recursive: true });
  const files = fs.readdirSync(folder, { recursive: true }).filter((f) => /\.pdf$/i.test(f)).map((f) => `${code}/${f.split(path.sep).join('/')}`).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  fs.writeFileSync(out, `${JSON.stringify(skeleton(code, name, files), null, 1)}\n`, { flag: 'wx' });
  console.log(`Made ${out} with ${files.length} files.${files.length ? '' : ' Put the PDFs in that folder first to have them listed.'}\nNext: fill in the topics. See docs/adding-a-module.md`);
}
