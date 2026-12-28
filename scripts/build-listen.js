// Builds the helper that turns speech into text, native/listen.swift. Needs a Mac with Apple's Command Line Tools.
// npm run dist puts it in the app. To run from source, node scripts/build-listen.js makes build/listen for NOODLE_LISTEN.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const native = path.join(root, 'native');
// The first macOS whose SDK has the speech recognition it uses.
const SINCE = 26;

export function buildListen(out) {
  const sdk = execFileSync('xcrun', ['--sdk', 'macosx', '--show-sdk-version'], { encoding: 'utf8' }).trim();
  const old = parseInt(sdk, 10) < SINCE;
  const cache = fs.mkdtempSync(path.join(os.tmpdir(), 'noodle-listen-'));
  try {
    execFileSync('xcrun', ['swiftc', '-O', '-parse-as-library', '-swift-version', '5', '-target', `arm64-apple-macosx${SINCE}.0`,
      '-module-cache-path', cache, path.join(native, 'listen.swift'), '-o', out, '-framework', 'Speech', '-framework', 'AVFAudio',
      // An older SDK can't say what is in Speech, so take our word for it and find it when it runs.
      ...(old ? ['-I', path.join(native, 'speech'), '-Xlinker', '-undefined', '-Xlinker', 'dynamic_lookup'] : []),
    ], { stdio: ['ignore', 'inherit', 'inherit'] });
  } finally {
    fs.rmSync(cache, { recursive: true, force: true });
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  fs.mkdirSync(path.join(root, 'build'), { recursive: true });
  console.log(`Built ${buildListen(path.join(root, 'build', 'listen'))}`);
}
