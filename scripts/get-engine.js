// Puts llama.cpp's server, which runs the free model, in build/engine for the app to carry.  node scripts/get-engine.js
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const RELEASE = 'b13368';
const URL = `https://github.com/ggml-org/llama.cpp/releases/download/${RELEASE}/llama-${RELEASE}-bin-macos-arm64.tar.gz`;
// Of that file. Change it together with RELEASE.
const SHA256 = '615d610946ca893197d29d6fe4fced29db4a65aafc06c6883617902cdf8b066c';
const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'build', 'engine');
// The server and what it loads. The archive's many other tools are left out.
const wanted = (name) => name === 'llama-server' || name === 'LICENSE' || /\.(dylib|so|metallib)$/.test(name);

export async function getEngine({ url = URL, sha256 = SHA256, dir = DIR } = {}) {
  if (!sha256) throw new Error(`No SHA-256 is pinned for the engine. Fill in SHA256 in scripts/get-engine.js with the checksum of ${url}`);
  const stamp = `${RELEASE} ${sha256}\n`;
  const version = path.join(dir, 'version');
  if (fs.existsSync(path.join(dir, 'llama-server')) && fs.existsSync(version) && fs.readFileSync(version, 'utf8') === stamp) return dir;

  const res = await fetch(url);
  if (!res.ok) throw new Error(`Couldn't download the engine: ${res.status} from ${url}`);
  const archive = Buffer.from(await res.arrayBuffer());
  const got = crypto.createHash('sha256').update(archive).digest('hex');
  if (got !== sha256) throw new Error(`The engine's checksum is wrong. Expected ${sha256}, got ${got}`);

  fs.mkdirSync(path.dirname(dir), { recursive: true });
  const temp = fs.mkdtempSync(`${dir}-`);
  try {
    const [whole, kept] = ['whole', 'kept'].map((name) => path.join(temp, name));
    fs.mkdirSync(whole);
    fs.mkdirSync(kept);
    fs.writeFileSync(path.join(temp, 'engine.tar.gz'), archive);
    execFileSync('tar', ['-xzf', path.join(temp, 'engine.tar.gz'), '-C', whole]);
    const from = path.join(whole, `llama-${RELEASE}`);
    // Moving keeps the symlinks between the dylibs as they are.
    for (const name of fs.readdirSync(from).filter(wanted)) fs.renameSync(path.join(from, name), path.join(kept, name));
    for (const name of ['llama-server', 'LICENSE']) {
      if (!fs.existsSync(path.join(kept, name))) throw new Error(`The engine's archive has no ${name}`);
    }
    fs.writeFileSync(path.join(kept, 'version'), stamp);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.renameSync(kept, dir);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
  return dir;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`The engine is in ${await getEngine()}`);
