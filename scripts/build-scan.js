// Builds the helper that scans handwriting, native/scan.swift. Needs a Mac with Apple's Command Line Tools.
// npm run dist puts it in the app. To run from source, node scripts/build-scan.js makes build/scan for NOODLE_SCAN.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export function buildScan(out) {
  const cache = fs.mkdtempSync(path.join(os.tmpdir(), 'noodle-scan-'));
  try {
    execFileSync('xcrun', ['swiftc', '-O', '-swift-version', '5', '-target', 'arm64-apple-macosx26.0',
      '-module-cache-path', cache, path.join(root, 'native', 'scan.swift'), '-o', out], { stdio: ['ignore', 'inherit', 'inherit'] });
  } finally {
    fs.rmSync(cache, { recursive: true, force: true });
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  fs.mkdirSync(path.join(root, 'build'), { recursive: true });
  console.log(`Built ${buildScan(path.join(root, 'build', 'scan'))}`);
}
