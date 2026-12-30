// Reads a text file from the course files once, and keeps what `parse` made of it.
const read = new Map();

// After a module changes, its files are read again.
export function forget(code) {
  for (const file of read.keys()) if (file.startsWith(`${code}/`)) read.delete(file);
}

export function courseText(file, parse) {
  if (!read.has(file)) {
    const text = fetch(`noodle://app/assets/${file.split('/').map(encodeURIComponent).join('/')}`)
      .then((r) => { if (!r.ok) throw new Error(file); return r.text(); })
      .then(parse)
      // Not there yet, so look again next time.
      .catch(() => { read.delete(file); return parse(''); });
    read.set(file, text);
  }
  return read.get(file);
}
