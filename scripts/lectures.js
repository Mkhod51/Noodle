// Makes <code>/lectures.json in the course files from a markdown table of recordings.
//   npm run lectures -- CS275 path/to/CS275_LECTURES.md [--replace]
import fs from 'node:fs';
import path from 'node:path';
import { assets } from './lib/assets.js';
import { changes, parseLectures } from './lib/lectures.js';

const args = process.argv.slice(2);
const replace = args.includes('--replace');
const [code, from] = args.filter((a) => a !== '--replace');
// A folder named by NOODLE_ASSETS is used even before it exists.
const dir = process.env.NOODLE_ASSETS || assets;
const stop = (why) => { console.error(why); process.exit(1); };

if (!/^[A-Za-z0-9]+$/.test(code || '') || !from) stop('Use: npm run lectures -- CS275 path/to/CS275_LECTURES.md [--replace]');
if (!dir) stop('No course files here. Set NOODLE_ASSETS to their folder.');

const lectures = parseLectures(code, fs.readFileSync(from, 'utf8'));
if (!lectures.length) stop(`No recorded lectures found in ${from}`);
const ids = new Set(lectures.map((l) => l.id));
if (ids.size < lectures.length) stop('Two lectures have the same number.');

const file = path.join(dir, code, 'lectures.json');
const text = `${JSON.stringify({ lectures }, null, 1)}\n`;
if (fs.existsSync(file)) {
  const old = fs.readFileSync(file, 'utf8');
  if (old === text) { console.log(`${file} is already up to date (${lectures.length} lectures)`); process.exit(0); }
  let before = null;
  try { before = JSON.parse(old).lectures; } catch { /* It cannot be compared, only replaced. */ }
  const found = before ? changes(before, lectures) : ['the file there cannot be read'];
  console.log(found.length ? found.join('\n') : 'Only the order or the layout of the file differs.');
  if (!replace) stop(`${file} is already there. Nothing was written. Add --replace to overwrite it.`);
}
fs.mkdirSync(path.dirname(file), { recursive: true });
fs.writeFileSync(file, text);
console.log(`Wrote ${lectures.length} lectures to ${file}`);
