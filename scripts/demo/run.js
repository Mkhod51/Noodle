// npm run demo: Noodle with made-up modules and progress, for screenshots and videos. It never touches your own.
//   npm run demo -- --again    puts the made-up progress back to how it started
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import electron from 'electron';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = process.env.NOODLE_DEMO || path.join(os.tmpdir(), 'noodle-demo');
const { ELECTRON_RUN_AS_NODE, ...env } = process.env;
const run = (args, more = {}) => spawnSync(electron, args, { stdio: 'inherit', env: { ...env, ...more } }).status;
if (process.argv.includes('--again') || !fs.existsSync(path.join(out, 'progress.json'))) {
  fs.mkdirSync(out, { recursive: true });
  if (run([path.join(here, 'make.cjs'), out])) process.exit(1);
}
if (!process.argv.includes('--make')) run([path.join(here, '..', '..')], { NOODLE_DATA: out, NOODLE_ASSETS: path.join(out, 'assets') });
