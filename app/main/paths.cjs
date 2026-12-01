const path = require('node:path');

// Join a request path to a folder, and refuse anything that climbs out of it.
function inside(base, request) {
  const file = path.normalize(path.join(base, request));
  return file === base || file.startsWith(base + path.sep) ? file : null;
}

module.exports = { inside };
