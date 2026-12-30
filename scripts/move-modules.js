// Moves modules from before Noodle 2, when they were part of the app, into the student's modules folder.
//   node scripts/move-modules.js <folder with index.json and the module files>
// Ids stay the same, so all progress stays. Nothing that is already there is replaced.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assets } from './lib/assets.js';

export function moveModules(from, to) {
  const read = (id) => JSON.parse(fs.readFileSync(path.join(from, `${id}.json`), 'utf8'));
  return read('index').map((id, i) => {
    const mod = read(id);
    const folder = path.join(to, mod.code);
    if (!fs.existsSync(folder)) return { code: mod.code, moved: false, why: 'its files are not there' };
    const { id: _id, code, name, ...rest } = mod;
    try { fs.writeFileSync(path.join(folder, 'module.json'), `${JSON.stringify({ id, code, name, position: i + 1, ...rest }, null, 1)}\n`, { flag: 'wx' }); } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      return { code, moved: false, why: 'it is already there' };
    }
    return { code, moved: true };
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [from] = process.argv.slice(2);
  if (!from || !assets) { console.error(assets ? 'Use: node scripts/move-modules.js <folder with the old module files>' : 'No modules folder here. Set NOODLE_ASSETS to it.'); process.exit(1); }
  for (const m of moveModules(from, assets)) console.log(m.moved ? `${m.code} moved` : `${m.code} left alone, because ${m.why}`);
}
