const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');

const REPO = 'https://github.com/Mkhod51/Noodle-assets.git';

const filled = (dir) => {
  try { return fs.readdirSync(dir).some((name) => !name.startsWith('.')); } catch { return false; }
};

// Course files are looked for in this order: NOODLE_ASSETS, the folder the installer fills,
// then an assets folder next to the code (handy while developing).
function createAssets({ root, userData, run = execFile, repo = REPO }) {
  const installed = path.join(userData, 'assets');
  const places = [process.env.NOODLE_ASSETS, installed, path.join(root, 'assets')].filter(Boolean);
  const dir = () => places.find(filled) || installed;

  const git = (args) => new Promise((resolve) => {
    run('git', args, { env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }, timeout: 15 * 60 * 1000 }, (error, _out, err) => {
      resolve(error ? { ok: false, error: String(err || error.message).trim().split('\n').pop() } : { ok: true });
    });
  });

  return {
    dir,
    status: () => ({ ready: filled(dir()), dir: dir() }),
    // Downloads the private course files, or updates them if they are already there.
    install() {
      if (fs.existsSync(path.join(installed, '.git'))) return git(['-C', installed, 'pull', '--ff-only']);
      if (filled(installed)) return Promise.resolve({ ok: false, error: 'The course files folder is not a git copy.' });
      fs.mkdirSync(userData, { recursive: true });
      return git(['clone', '--depth', '1', repo, installed]);
    },
  };
}

module.exports = { createAssets };
