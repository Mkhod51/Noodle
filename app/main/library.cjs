// The student's modules on disk. Each is one folder, with everything about it inside:
//   CS101/module.json    topics, subtopics and questions, pointing at pages of the PDFs
//   CS101/setup.json     what each file is for and how far setting it up has got
//   CS101/files/*.pdf    the files the student added
//   CS101/questions/, CS101/quiz/    text, one file for each question and each quiz
//   CS101/reading/       what scanned files say: .md to read, .json with where each line is
// It never overwrites or deletes a student's PDF.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { makePdf } = require('./paper.cjs');
const { TURNS } = require('./office.cjs');

const CODE = /^[\p{L}\p{N}][\p{L}\p{N} _-]{0,23}$/u;
const TEXT = /^(questions|quiz)\/[a-z0-9][a-zA-Z0-9._-]*\.md$/;
const LIMIT = 2000;

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const entries = (dir) => { try { return fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; } };

// Goes to a temporary file first, so a crash can't leave half a file.
function writeSafely(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.tmp`;
  fs.writeFileSync(temp, text);
  fs.renameSync(temp, file);
}

// What can be added: PDFs, zips, and the PowerPoint and Word files that can be turned into PDFs.
const TAKES = (name) => /\.(pdf|zip)$/i.test(name) || TURNS.test(name);

// Whether there is a file to add somewhere near the top of a folder. Safari opens zips into folders by itself.
const holdsFiles = (at, depth = 0) => entries(at).some((e) => !e.name.startsWith('.') && (e.isFile() ? TAKES(e.name) : e.isDirectory() && depth < 4 && holdsFiles(path.join(at, e.name), depth + 1)));

function createLibrary({ dir, unzip, toPdf, trash, downloads }) {
  const folder = (code) => {
    if (!CODE.test(code || '')) throw new Error('That module name can’t be used.');
    return path.join(dir(), code);
  };
  const has = (code) => fs.existsSync(path.join(folder(code), 'module.json'));
  const mine = (code) => { if (!has(code)) throw new Error(`There is no module called ${code}.`); return folder(code); };

  // Broken module files are named, so one of them can't hide the rest.
  function list() {
    const modules = [];
    const broken = [];
    for (const e of entries(dir())) {
      if (!e.isDirectory() || !CODE.test(e.name)) continue;
      const file = path.join(dir(), e.name, 'module.json');
      if (!fs.existsSync(file)) continue;
      try {
        const mod = readJson(file);
        if (!mod.id || !Array.isArray(mod.topics) || !Array.isArray(mod.files)) throw new Error('not a module');
        modules.push({ ...mod, code: e.name });
      } catch { broken.push(e.name); }
    }
    modules.sort((a, b) => (a.position ?? 1e9) - (b.position ?? 1e9) || a.code.localeCompare(b.code, 'en', { numeric: true }));
    return { modules, broken };
  }

  // `used` are the ids that still have ticks saved, maybe from a module that was taken away. A new one never gets them.
  function add({ code, name, used = [] }) {
    const clean = String(code || '').trim().replace(/\s+/g, ' ');
    if (!CODE.test(clean)) return { ok: false, why: 'code' };
    // The Mac treats cs101 and CS101 as one folder.
    if (entries(dir()).some((e) => e.name.toLowerCase() === clean.toLowerCase())) return { ok: false, why: 'taken' };
    const { modules } = list();
    const slug = clean.toLowerCase().replace(/ /g, '-');
    if (modules.some((m) => m.id === slug)) return { ok: false, why: 'taken' };
    let id = slug;
    for (let n = 2; used.includes(id) || modules.some((m) => m.id === id); n += 1) id = `${slug}-${n}`;
    const year = new Date().getFullYear() + (new Date().getMonth() >= 5 ? 1 : 0);
    const mod = { id, code: clean, name: String(name || '').trim(), position: Math.max(0, ...modules.map((m) => m.position || 0)) + 1, exam: { date: `${year}-05-15`, placeholder: true }, topics: [], files: [] };
    write(clean, { mod, setup: { files: {}, checks: [] } });
    return { ok: true, code: clean, id };
  }

  function read(code) {
    const at = mine(code);
    const file = path.join(at, 'setup.json');
    return { mod: { ...readJson(path.join(at, 'module.json')), code }, setup: fs.existsSync(file) ? readJson(file) : null };
  }

  function write(code, { mod, setup, texts = {} }) {
    const at = folder(code);
    if (!mod?.id || mod.code !== code || !Array.isArray(mod.topics)) throw new Error('That is not a module.');
    // The text goes first: a question without its text is worse than text without a question.
    for (const [name, text] of Object.entries(texts)) {
      if (!TEXT.test(name)) throw new Error(`${name} can’t be written.`);
      writeSafely(path.join(at, name), text);
    }
    const file = path.join(at, 'module.json');
    if (fs.existsSync(file)) fs.copyFileSync(file, `${file}.bak`);
    if (setup) writeSafely(path.join(at, 'setup.json'), `${JSON.stringify(setup, null, 1)}\n`);
    writeSafely(file, `${JSON.stringify(mod, null, 1)}\n`);
  }

  const text = (code, name) => {
    if (!TEXT.test(name)) return '';
    try { return fs.readFileSync(path.join(mine(code), name), 'utf8'); } catch { return ''; }
  };

  // Every PDF in what was dropped or chosen: files, folders and zips. `from` is the way to it, for guessing what it is.
  async function gather(paths, temps) {
    const pdfs = [];
    const skipped = [];
    const walk = async (at, from, depth) => {
      if (pdfs.length + skipped.length >= LIMIT || /^[.~]/.test(path.basename(at)) || path.basename(at) === '__MACOSX') return;
      const stat = fs.lstatSync(at);
      if (stat.isDirectory()) {
        if (depth < 12) for (const e of entries(at)) await walk(path.join(at, e.name), `${from}/${e.name}`, depth + 1);
      } else if (!stat.isFile()) return;
      else if (/\.pdf$/i.test(at) || (toPdf && TURNS.test(at))) pdfs.push({ at, from });
      else if (/\.zip$/i.test(at) && depth < 12) {
        const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'noodle-zip-'));
        temps.push(temp);
        try { await unzip(at, temp); } catch { skipped.push(from); return; }
        await walk(temp, from.replace(/\.zip$/i, ''), depth + 1);
      } else skipped.push(from);
    };
    for (const p of paths) await walk(fs.realpathSync(p), path.basename(p), 0);
    // Lecturers often put up slides both ways. The PDF is the one that is sure to look right.
    const plain = (from) => from.replace(/\.\w+$/, '').toLowerCase();
    const ready = new Set(pdfs.filter((p) => !TURNS.test(p.at)).map((p) => plain(p.from)));
    return { pdfs: pdfs.filter((p) => !TURNS.test(p.at) || !ready.has(plain(p.from))), skipped };
  }

  // Copies PDFs in, with PowerPoint and Word files turned into PDFs first, and leaves the student's own files where they are. The same file twice is only added once, whatever it is
  // called, because a browser names the second download "Sheet 1 (1)". onStep hears how many are in, { done, total }.
  // `there` is where each one that was there already is.
  async function bring(code, paths, onStep = () => {}) {
    const at = path.join(mine(code), 'files');
    fs.mkdirSync(at, { recursive: true });
    const temps = [];
    try {
      const { pdfs, skipped } = await gather(paths, temps);
      const added = [];
      const there = [];
      const rough = [];
      const names = new Map();
      const sizes = new Map();
      const keep = (name, size) => { names.set(name.toLowerCase(), name); sizes.set(size, [...(sizes.get(size) || []), name]); };
      for (const e of entries(at)) if (e.isFile()) keep(e.name, fs.statSync(path.join(at, e.name)).size);
      for (const [i, pdf] of pdfs.entries()) {
        onStep({ done: i, total: pdfs.length });
        // So the rest of Noodle can carry on between files.
        await new Promise(setImmediate);
        const turned = TURNS.test(pdf.at) ? await toPdf(pdf.at).catch(() => null) : { pdf: fs.readFileSync(pdf.at) };
        if (!turned) { skipped.push(pdf.from); continue; }
        const bytes = turned.pdf;
        const twin = (sizes.get(bytes.length) || []).find((name) => fs.readFileSync(path.join(at, name)).equals(bytes));
        if (twin) { there.push({ file: `${code}/files/${twin}`, from: pdf.from }); continue; }
        const base = path.basename(pdf.at).replace(/\.\w+$/, '').normalize('NFC').replace(/[/\\:]/g, '-').trim() || 'File';
        let name = `${base}.pdf`;
        for (let n = 2; names.has(name.toLowerCase()); n += 1) name = `${base} ${n}.pdf`;
        // "wx" fails if something is there after all, so nothing is ever replaced.
        fs.writeFileSync(path.join(at, name), bytes, { flag: 'wx' });
        keep(name, bytes.length);
        if (turned.lost) rough.push(name);
        added.push({ file: `${code}/files/${name}`, from: pdf.from });
      }
      return { ok: true, added, same: there.length, there, skipped, rough };
    } finally {
      for (const t of temps) fs.rmSync(t, { recursive: true, force: true });
    }
  }

  // Scanned pages become one PDF among the module's files, under a name that isn't taken.
  function scanned(code, name, pictures) {
    const at = path.join(mine(code), 'files');
    if (!Array.isArray(pictures) || !pictures.length || pictures.length > 500) throw new Error('There are no pages to add.');
    const pdf = makePdf(pictures.map((p) => Buffer.from(String(p), 'base64')));
    fs.mkdirSync(at, { recursive: true });
    const base = String(name || '').normalize('NFC').replace(/\.pdf$/i, '').replace(/[/\\:\x00-\x1f]/g, '-').replace(/^[.\s]+/, '').trim().slice(0, 80) || 'Scanned pages';
    const there = new Set(entries(at).map((e) => e.name.toLowerCase()));
    let file = `${base}.pdf`;
    for (let n = 2; there.has(file.toLowerCase()); n += 1) file = `${base} ${n}.pdf`;
    fs.writeFileSync(path.join(at, file), pdf, { flag: 'wx' });
    return { ok: true, added: [{ file: `${code}/files/${file}`, from: file }], same: 0, skipped: [] };
  }

  // What a scanned file says. `file` is as in module.json, such as "CS101/files/Chapter 4.pdf".
  function readingOf(code, file) {
    const name = path.basename(String(file));
    if (file !== `${code}/files/${name}` || !/\.pdf$/i.test(name)) throw new Error('That file isn’t in this module.');
    return path.join(mine(code), 'reading', name.replace(/\.pdf$/i, ''));
  }
  const reading = (code, file) => { try { return readJson(`${readingOf(code, file)}.json`); } catch { return null; } };
  function keepReading(code, file, pages, markdown) {
    const at = readingOf(code, file);
    writeSafely(`${at}.json`, `${JSON.stringify({ pages })}\n`);
    writeSafely(`${at}.md`, markdown);
  }

  // What has arrived in Downloads since a time, newest first. Only looks when asked, and changes nothing there.
  function arrived(since) {
    const at = downloads();
    // A folder macOS won't let Noodle read is not the same as an empty one.
    const found = fs.readdirSync(at, { withFileTypes: true });
    return found.filter((e) => !e.name.startsWith('.') && (e.isFile() ? TAKES(e.name) : e.isDirectory())).flatMap((e) => {
      const file = path.join(at, e.name);
      const stat = fs.statSync(file, { throwIfNoEntry: false });
      const when = stat && Math.max(stat.birthtimeMs, stat.mtimeMs);
      return stat && when >= since && (e.isFile() || holdsFiles(file)) ? [{ name: e.name, path: file, when, folder: e.isDirectory() }] : [];
    }).sort((a, b) => b.when - a.when).slice(0, 300);
  }

  return {
    list, add, read, write, text, bring, arrived, scanned, reading, keepReading,
    where: (file) => { const at = path.join(dir(), file); return at.startsWith(dir() + path.sep) ? at : null; },
    // Goes to the Bin, so it can be put back.
    remove: async (code) => { await trash(mine(code)); return { ok: true }; },
  };
}

module.exports = { createLibrary };
