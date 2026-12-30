// Joins the setup engine to the real PDFs, the disk, ChatGPT and Claude.
import { mathsProblems } from '../markdown.js';
import { inkIn, pageCount, pageLines, pagePicture, pageStarts } from '../pdf.js';
import { createEngine } from './engine.js';
import { createAnswers } from './claude.js';
import { createRunner } from './runner.js';
import { addFiles, arrange, emptySetup, progressOf } from './steps.js';

const page = (name) => fetch(new URL(`../../setup/${name}`, import.meta.url)).then((r) => r.text());

// `changed(code, carry)` runs after a module is saved, so the rest of the app can read it again.
export function createSetup(noodle, { changed }) {
  const disk = {
    read: async (code) => { const got = await noodle.modules.read(code); if (!got.mod) throw new Error(got.error || 'That module could not be read.'); return got; },
    text: (code, file) => noodle.modules.text(code, file),
    write: async (code, what) => { const got = await noodle.modules.write(code, what); if (!got.ok) throw new Error(got.error || 'That could not be saved.'); },
  };
  const watchers = new Set();
  const tell = () => watchers.forEach((fn) => fn());
  const guide = () => page('guide.md');
  const engine = createEngine({ disk, pdf: { page: pageLines, ink: inkIn, starts: pageStarts }, maths: mathsProblems, guide, changed: async (code, carry) => { await changed(code, carry); tell(); } });
  const picture = (file, n) => pagePicture(file, n, 1100);

  let model = null;
  const runner = createRunner({ engine, picture, ask: (body) => noodle.chatgpt.ask({ model, ...body }) });
  const claude = { code: null, title: null };
  const list = async () => {
    const { modules = [] } = await noodle.modules.list();
    return Promise.all(modules.map(async (mod) => {
      const { setup } = await disk.read(mod.code);
      return { code: mod.code, name: mod.name, progress: progressOf(mod, setup || emptySetup()), paths: mod.files.flatMap((g) => g.files.map((f) => f.file)) };
    }));
  };
  noodle.onClaude(createAnswers({ engine, list, picture, heard: (code, title) => { Object.assign(claude, { code, title }); tell(); } }));

  return {
    engine, runner, claude, guide,
    downloading: () => page('downloading.md'),
    watch(fn) { watchers.add(fn); const off = runner.watch(fn); return () => { watchers.delete(fn); off(); }; },
    read: disk.read,
    state: async (code) => { const { mod, setup } = await disk.read(code); return { mod, setup: setup || emptySetup(), progress: progressOf(mod, setup || emptySetup()) }; },
    // Copies files in, works out what each is, and makes a topic of each lecture file.
    async bring(code, paths) {
      const got = await noodle.modules.bring(code, paths);
      if (!got.ok) throw new Error(got.error || 'Those files could not be added.');
      const files = [];
      const bad = [];
      for (const f of got.added) {
        try { files.push({ ...f, pages: await pageCount(f.file) }); } catch { bad.push(f.file.split('/').at(-1)); }
      }
      if (files.length) await engine.edit(code, ({ mod, setup }) => addFiles(mod, setup, files));
      return { ...got, added: files, bad };
    },
    setFile: (code, file, now) => engine.edit(code, ({ mod, setup }) => { Object.assign(setup.files[file], now); arrange(mod, setup); }),
    clearChecks: (code) => engine.edit(code, ({ setup }) => { setup.checks = []; }),
    async chatgpt(code, chosen) { model = chosen; await runner.start(code); },
    stopChatgpt() { runner.stop(); noodle.chatgpt.stop(); },
  };
}
