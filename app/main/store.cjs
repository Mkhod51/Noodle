const fs = require('node:fs');
const path = require('node:path');

// One JSON file. Every save goes to a temporary file first and the last good copy is kept,
// so a crash in the middle of a save can't lose your progress.
function read(file) {
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return data && typeof data === 'object' && !Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}

// A save that fails, usually because the disk is full, is tried again until it works. `failed(error)` is called for the
// first one only, and again if it starts failing after working.
function createStore(file, delay = 250, { failed = () => {}, again = 5000 } = {}) {
  const backup = `${file}.bak`;
  const data = read(file) || read(backup) || {};
  let timer = null;
  let failing = false;
  // A damaged file is kept beside the new one, in case something in it can be rescued.
  let damaged = null;
  if (fs.existsSync(file) && !read(file)) {
    damaged = `${file}.damaged-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}`;
    try { fs.copyFileSync(file, damaged, fs.constants.COPYFILE_EXCL); } catch { /* One from this second is already there. */ }
  }

  function flush() {
    if (!timer) return;
    clearTimeout(timer);
    timer = null;
    try {
      write();
      failing = false;
    } catch (e) {
      timer = setTimeout(flush, again);
      if (!failing) { failing = true; failed(e); }
    }
  }

  function write() {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temp = `${file}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(data, null, 1));
    if (read(file)) fs.copyFileSync(file, backup);
    fs.renameSync(temp, file);
  }

  return {
    all: () => data,
    // Where a damaged file was kept, and whether anything was saved from before it.
    damaged: damaged && { file: damaged, rescued: Object.keys(data).length > 0 },
    get: (key) => data[key],
    set(key, value) {
      data[key] = value;
      clearTimeout(timer);
      timer = setTimeout(flush, delay);
    },
    flush,
  };
}

module.exports = { createStore };
