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

function createStore(file, delay = 250) {
  const backup = `${file}.bak`;
  const data = read(file) || read(backup) || {};
  let timer = null;

  function flush() {
    if (!timer) return;
    clearTimeout(timer);
    timer = null;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temp = `${file}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(data, null, 1));
    if (read(file)) fs.copyFileSync(file, backup);
    fs.renameSync(temp, file);
  }

  return {
    all: () => data,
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
