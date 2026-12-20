// Builds dist/Noodle.app and dist/Noodle-mac.zip. Run it on a Mac:  npm run dist
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { packager } from '@electron/packager';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const arch = process.env.NOODLE_ARCH || 'arm64';

const [folder] = await packager({
  dir: root,
  out: dist,
  overwrite: true,
  platform: 'darwin',
  arch,
  name: 'Noodle',
  appBundleId: 'com.mkhod51.noodle',
  appCategoryType: 'public.app-category.education',
  icon: path.join(root, 'build', 'icon.icns'),
  asar: true,
  // Course files never go in the app, so the download can be public.
  ignore: [/^\/(assets|dist|build|docs|scripts|test|\.git|\.github|\.claude)($|\/)/, /^\/([A-Z]+\.md|\.gitignore)$/],
});

const app = path.join(folder, 'Noodle.app');
const zip = path.join(dist, 'Noodle-mac.zip');

if (process.platform === 'darwin') {
  // Apple silicon only runs signed apps. "-" signs it for local use, without an Apple account.
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' });
  execFileSync('codesign', ['--verify', '--deep', app], { stdio: 'inherit' });
  fs.rmSync(zip, { force: true });
  execFileSync('ditto', ['-c', '-k', '--keepParent', app, zip]);
  console.log(`Built ${zip}`);
} else {
  console.log(`Built ${app}. It still has to be signed on a Mac before it will open.`);
}
