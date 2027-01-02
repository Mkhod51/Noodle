// Joins the setup engine to the real PDFs, the disk, ChatGPT, Claude and the free model.
import { mathsProblems, parseQuestion } from '../markdown.js';
import { forgetLines, inkIn, isScan, pageCount, pageLines, pageLook, pagePicture, pageStarts, useReadings } from '../pdf.js';
import { createEngine } from './engine.js';
import { createAnswers } from './claude.js';
import { createReader, MOSTLY } from './reader.js';
import { createRunner } from './runner.js';
import { choose } from './mac/maker.js';
import { lasting } from './mac/talk.js';
import { createMacRunner } from './mac/runner.js';
import { guessKind, looksDue, titleOf } from './kinds.js';
import { createCount, createPace } from './pace.js';
import { addFiles, arrange, emptySetup, progressOf } from './steps.js';

const BREAK = 15 * 60 * 1000;
const nameOf = (file) => file.split('/').at(-1);
const page = (name) => fetch(new URL(`../../setup/${name}`, import.meta.url)).then((r) => r.text());

// `changed(code, carry)` runs after a module is saved, so the rest of the app can read it again.
// `fixed` hears what a check put right, and `saved` keeps what to carry on with after Noodle closes.
export function createSetup(noodle, { changed, fixed = () => {}, saved }) {
  const disk = {
    read: async (code) => { const got = await noodle.modules.read(code); if (!got.mod) throw new Error(got.error || 'That module could not be read.'); return got; },
    text: (code, file) => noodle.modules.text(code, file),
    write: async (code, what) => { const got = await noodle.modules.write(code, what); if (!got.ok) throw new Error(got.error || 'That could not be saved.'); },
  };
  const watchers = new Set();
  const tell = () => watchers.forEach((fn) => fn());
  const guide = () => page('guide.md');
  // Scanned pages are read before anything asks for their lines, so nothing else has to know that they were scanned.
  const reader = createReader({
    pdf: { isScan, count: pageCount, size: pageLines, picture: pagePicture, forget: forgetLines },
    read: (bytes) => noodle.scanRead(bytes),
    disk: { get: (code, file) => noodle.modules.reading(code, file), keep: (code, file, pages, markdown) => noodle.modules.keepReading(code, file, pages, markdown) },
  });
  useReadings(reader.pages);
  const linesOn = async (file, n) => { await reader.quick(file, n); return pageLines(file, n); };
  const starts = async (file) => { await reader.all(file); return pageStarts(file); };
  const engine = createEngine({ disk, pdf: { page: linesOn, ink: inkIn, starts }, maths: mathsProblems, guide, changed: async (code, carry) => { await changed(code, carry); tell(); } });
  const picture = (file, n) => pagePicture(file, n, 1100);

  let model = null;
  const runner = createRunner({ engine, picture, ask: (body) => noodle.chatgpt.ask({ model, ...body }) });
  const wordsOf = async (code, id) => parseQuestion(await disk.text(code, `questions/${id}.md`)).question;
  // The free model reads a scan itself, for its formulas, unless the file only has a few pictures in it.
  const look = async (file, n, { ask, say, scan }) => {
    const first = await reader.quick(file, n);
    if (first && !first.careful && scan) { say(`Reading page ${n} of ${titleOf(file)}`); await reader.careful(file, n, { ask }); }
    const now = await pageLook(file, n);
    const { careful, doubt } = (first && await reader.quick(file, n)) || {};
    return { ...now, doubt, careful: careful && !doubt };
  };
  const onMac = createMacRunner({ engine, mac: noodle.mac, page: look, maths: mathsProblems, textOf: disk.text, questionOf: (code, q) => wordsOf(code, q.id),
    modules: async () => (await noodle.modules.list()).modules || [], kept: lasting('setup'), fixed, pace: createPace(saved.get('pace'), (now) => saved.set('pace', now)), remember: (now) => saved.set('onMac', { ...saved.get('onMac'), ...now }) });
  const claude = { code: null, title: null };
  // ChatGPT and Claude are timed by how fast the percentage goes up. A long break starts it again.
  let outside = {};
  const pacing = (code, percent) => {
    const at = Date.now();
    if (outside.code !== code || at - outside.at > BREAK || percent < outside.percent) outside = { code, at, percent, count: createCount(), time: null };
    if (percent !== outside.percent || !outside.started) Object.assign(outside, { at, percent, started: true, time: outside.count(percent, 100) ?? outside.time });
    return at - outside.at < BREAK ? outside.time : null;
  };
  const list = async () => {
    const { modules = [] } = await noodle.modules.list();
    return Promise.all(modules.map(async (mod) => {
      const { setup } = await disk.read(mod.code);
      return { code: mod.code, name: mod.name, progress: progressOf(mod, setup || emptySetup()), paths: mod.files.flatMap((g) => g.files.map((f) => f.file)) };
    }));
  };

  const DAY = 24 * 60 * 60 * 1000;
  const arrived = async (since) => { const got = await noodle.modules.arrived(since); if (!got.ok) throw new Error(got.error); return got.files; };
  // How adding files is going, for the screen: { code, what: 'copy', 'look' or 'read', file, done, total, time }, or null.
  let adding = null;
  let count = null;
  const along = (code, what, done, total, file = null) => {
    if (adding?.what !== what || adding.file !== file || adding.code !== code) count = createCount();
    adding = { code, what, file, done, total, time: count(done, total) };
    tell();
  };
  const arrivedAll = () => { adding = null; tell(); };
  let copying = null;
  noodle.onStep(({ done, total }) => { if (copying) along(copying, 'copy', done, total); });
  // Reads the scans among some files, and notes which files are scans. It carries on after the files are in.
  async function readScans(code, files, fresh = new Map()) {
    const found = new Map();
    const note = () => engine.edit(code, ({ mod, setup }) => {
      for (const [file, { scans, start }] of found) {
        const now = setup.files[file];
        if (!now) continue;
        now.scans = scans;
        // What a scan is for can be told better once it has been read, unless the student has said or it is being set up.
        const was = fresh.get(file);
        if (!scans || !start || !was || now.kind !== was.kind || now.read || onMac.state.code === code) continue;
        now.kind = guessKind(was.from, now.pages, start);
        if (now.kind === 'sheet' && looksDue(was.from, start)) now.due = true;
        arrange(mod, setup);
      }
      found.clear();
    });
    for (const file of files) {
      const stop = reader.watch(() => { const now = reader.state[file]; if (now) along(code, 'read', now.done, now.total, file); });
      const scans = await reader.all(file).catch(() => 0);
      stop();
      if (adding?.file === file) arrivedAll();
      found.set(file, { scans, start: scans ? await startOf(file) : null });
      // Saving has every screen look again, so files that aren't scans are noted together.
      if (scans) await note();
    }
    if (found.size) await note();
  }
  const startOf = async (file) => { const { lines, width, height } = await pageLines(file, 1).catch(() => ({ lines: [] })); return lines.length ? { lines: lines.map((l) => l.text), wide: width > height } : null; };
  // Copies files in, works out what each is, and makes a topic of each lecture file.
  const bring = async (code, paths) => {
    copying = code;
    along(code, 'copy', 0, 0);
    try { const got = await noodle.modules.bring(code, paths); copying = null; return await take(code, got); } finally { copying = null; if (adding?.what !== 'read') arrivedAll(); }
  };
  // Pages scanned with the iPhone, as JPEGs in base64, become one more file.
  const scanned = async (code, name, pictures) => take(code, await noodle.modules.scanned(code, name, pictures));
  async function take(code, got) {
    if (!got.ok) throw new Error(got.error || 'Those files could not be added.');
    // Copied in before, but Noodle closed before the module had them, or they couldn't be opened.
    const { mod, setup } = await disk.read(code);
    const known = new Set([...Object.keys(setup?.files || {}), ...mod.files.flatMap((g) => g.files.map((f) => f.file))]);
    const taken = new Set(got.added.map((f) => f.file));
    const strays = (got.there || []).filter((f) => !known.has(f.file) && !taken.has(f.file) && taken.add(f.file));
    const all = [...got.added, ...strays];
    const files = [];
    const [bad, locked] = [[], []];
    for (const [i, f] of all.entries()) {
      along(code, 'look', i, all.length);
      try {
        const pages = await pageCount(f.file);
        if (pages) files.push({ ...f, pages, start: await startOf(f.file) }); else bad.push(nameOf(f.file));
      } catch (e) { (e?.name === 'PasswordException' ? locked : bad).push(nameOf(f.file)); }
    }
    const fresh = new Map();
    if (files.length) await engine.edit(code, ({ mod: now, setup: kept }) => { addFiles(now, kept, files); for (const f of files) fresh.set(f.file, { from: f.from || f.file, kind: kept.files[f.file].kind }); });
    readScans(code, files.map((f) => f.file), fresh).catch(() => {});
    return { ...got, added: files, same: got.same - strays.length, bad, locked };
  }
  noodle.onClaude(createAnswers({ engine, list, picture, bring, arrived: () => arrived(Date.now() - DAY), heard: (code, title) => { Object.assign(claude, { code, title }); tell(); } }));

  // One screen at a time hears the iPhone's scanner.
  let hearing = null;
  noodle.onScan((event) => hearing?.(event));

  return {
    hearScans(fn) { hearing = fn; },
    adding: () => adding,
    pacing,
    engine, runner, onMac, claude, guide, bring, scanned, arrived, reader,
    // Files from before Noodle could read scans are looked through when their module's setup page opens.
    findScans: (code, setup_) => readScans(code, Object.entries(setup_.files).filter(([, f]) => f.scans === undefined).map(([file]) => file)),
    // What to ask an AI that can use the student's browser. The same words for each, but for the last line.
    async fetching({ code, name }, address, who) {
      const END = { claude: `When that is done, use Noodle's add_downloads tool to add the files you downloaded to ${code}. Then stop, and tell me to check them in Noodle.`, chatgpt: 'When that is done, tell me to go back to Noodle, which will show the files so I can add them.' }[who];
      return (await page('fetching.md')).trim().replace('{MODULE}', () => [code, name].filter(Boolean).join(' ')).replace('{PAGE}', () => address || 'ask me for its address first').replace('{END}', () => END);
    },
    downloading: () => page('downloading.md'),
    watch(fn) { watchers.add(fn); const offs = [runner, onMac, reader].map((r) => r.watch(fn)); return () => { watchers.delete(fn); offs.forEach((off) => off()); }; },
    read: disk.read,
    state: async (code) => { const { mod, setup } = await disk.read(code); return { mod, setup: setup || emptySetup(), progress: progressOf(mod, setup || emptySetup()) }; },
    setFile: (code, file, now) => engine.edit(code, ({ mod, setup }) => { Object.assign(setup.files[file], now); arrange(mod, setup); }),
    wordsOf,
    // Puts a question the free model wasn't sure about where the student says it goes.
    async choose(code, id, to) { const words = await wordsOf(code, id); await engine.edit(code, ({ mod, setup }) => choose(mod, setup, id, to, words)); },
    clearChecks: (code) => engine.edit(code, ({ setup }) => { setup.checks = []; }),
    async chatgpt(code, chosen) { model = chosen; await runner.start(code); },
    stopChatgpt() { runner.stop(); noodle.chatgpt.stop(); },
  };
}
