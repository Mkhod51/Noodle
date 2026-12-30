// Builds dist/Noodle.app and dist/Noodle-mac.zip. Run it on a Mac:  npm run dist
// NOODLE_NAME="Noodle 2" builds one to try beside the real app, with its own name, data and keys.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { packager } from '@electron/packager';
import { getEngine } from './get-engine.js';
import { buildListen } from './build-listen.js';
import { buildScan } from './build-scan.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const name = process.env.NOODLE_NAME || 'Noodle';
const arch = process.env.NOODLE_ARCH || 'arm64';
// Runs the free model. It is only made for Apple silicon.
const engine = arch === 'arm64' ? await getEngine() : null;

const [folder] = await packager({
  dir: root,
  out: dist,
  overwrite: true,
  platform: 'darwin',
  arch,
  name,
  appBundleId: `com.mkhod51.${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
  appCategoryType: 'public.app-category.education',
  icon: path.join(root, 'build', 'icon.icns'),
  asar: true,
  // The name decides where the app keeps its data, so it has to be right inside the app too.
  afterCopy: [async ({ buildPath }) => {
    const file = path.join(buildPath, 'package.json');
    fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), productName: name }, null, 2));
  }],
  // What the Mac says when it asks about Downloads and the microphone.
  extendInfo: { NSDownloadsFolderUsageDescription: 'So it can show you the module files you just downloaded, and add the ones you choose.', NSMicrophoneUsageDescription: 'So you can say your working or a question instead of typing it. What you say is turned into text on this Mac.' },
  // Course files never go in the app, so the download can be public.
  ignore: [/^\/(assets|dist|build|docs|native|scripts|test|\.git|\.github|\.claude)($|\/)/, /^\/([A-Z]+\.md|\.gitignore)$/],
});

const app = path.join(folder, `${name}.app`);
const zip = path.join(dist, `${name.replace(/ /g, '-')}-mac.zip`);
const bundled = path.join(app, 'Contents', 'Resources', 'engine');
// Copied here and not with the packager's extraResource, which turns the dylibs' symlinks into paths on this computer.
if (engine) fs.cpSync(engine, bundled, { recursive: true, verbatimSymlinks: true });

// Whether a file is a program or library for the Mac, going by how it starts.
function machO(file) {
  const start = Buffer.alloc(4);
  const fd = fs.openSync(file, 'r');
  fs.readSync(fd, start, 0, 4, 0);
  fs.closeSync(fd);
  return ['cffaedfe', 'cafebabe'].includes(start.toString('hex'));
}

if (process.platform === 'darwin') {
  // Also only made for Apple silicon.
  const listen = arch === 'arm64' ? buildListen(path.join(app, 'Contents', 'Resources', 'listen')) : null;
  const scan = arch === 'arm64' ? buildScan(path.join(app, 'Contents', 'Resources', 'scan')) : null;
  for (const helper of [listen, scan].filter(Boolean)) execFileSync('codesign', ['--force', '--sign', '-', helper], { stdio: 'inherit' });
  // Apple silicon only runs signed apps. "-" signs it for local use, without an Apple account.
  // --deep doesn't reach loose files in Resources, so the engine's are signed one by one first.
  for (const entry of engine ? fs.readdirSync(bundled, { withFileTypes: true }) : []) {
    const file = path.join(bundled, entry.name);
    if (entry.isFile() && machO(file)) execFileSync('codesign', ['--force', '--sign', '-', file], { stdio: 'inherit' });
  }
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' });
  execFileSync('codesign', ['--verify', '--deep', app], { stdio: 'inherit' });
  fs.rmSync(zip, { force: true });
  execFileSync('ditto', ['-c', '-k', '--keepParent', app, zip]);
  console.log(`Built ${zip}`);
} else {
  console.log(`Built ${app}. It still has to be signed on a Mac before it will open.`);
}
