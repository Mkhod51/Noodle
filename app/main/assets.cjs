const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');

const filled = (dir) => {
  try { return fs.readdirSync(dir).some((name) => !name.startsWith('.')); } catch { return false; }
};

// Where the student's modules are kept, one folder each. Looked for in this order: NOODLE_ASSETS, the folder
// beside progress.json, then an assets folder next to the code (handy while developing).
function createAssets({ root, userData, run = execFile }) {
  const own = path.join(userData, 'assets');
  const places = [process.env.NOODLE_ASSETS, own, path.join(root, 'assets')].filter(Boolean);
  const dir = () => process.env.NOODLE_ASSETS || places.find(filled) || own;
  const git = () => fs.existsSync(path.join(dir(), '.git'));

  return {
    dir,
    // Someone who keeps their modules in a git repo can fetch what's new. Nobody needs to.
    status: () => ({ dir: dir(), git: git() }),
    update: () => new Promise((resolve) => {
      if (!git()) { resolve({ ok: false, error: 'The modules folder is not a git copy.' }); return; }
      run('git', ['-C', dir(), 'pull', '--ff-only'], { env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }, timeout: 15 * 60 * 1000 }, (error, _out, err) => {
        resolve(error ? { ok: false, error: String(err || error.message).trim().split('\n').pop() } : { ok: true });
      });
    }),
  };
}

module.exports = { createAssets };
