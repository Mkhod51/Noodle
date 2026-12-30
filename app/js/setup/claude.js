// What Noodle says to Claude when the student has connected it. The tools are described in app/addon/server.cjs.
import { fixPrompt } from './engine.js';

const text = (t) => ({ type: 'text', text: t });
const image = (data) => ({ type: 'image', data, mimeType: 'image/jpeg' });

// `list` gives the modules with { code, name, progress }, `picture(file, page)` a JPEG in base64.
export function createAnswers({ engine, list, picture, heard = () => {} }) {
  const find = async (name) => {
    const all = await list();
    const wanted = String(name || '').trim().toLowerCase();
    const mod = all.find((m) => m.code.toLowerCase() === wanted) || all.find((m) => m.name.toLowerCase() === wanted);
    if (!mod) throw new Error(`There is no module called "${name}" in Noodle. There ${all.length === 1 ? 'is' : 'are'}: ${all.map((m) => m.code).join(', ') || 'none yet'}. The student adds one with "Add a module" in Noodle.`);
    return mod;
  };
  const pictures = async (list_) => (await Promise.all(list_.map(async (p) => {
    try { return [text(`${p.file.split('/').at(-1)}, page ${p.page}:`), image(await picture(p.file, p.page))]; } catch { return []; }
  }))).flat();

  const tools = {
    async list_modules() {
      const all = await list();
      if (!all.length) return [text('There are no modules in Noodle yet. Ask the student to press "Add a module" in Noodle and add the files they downloaded.')];
      return [text(all.map((m) => `${m.code} (${m.name || 'no name'}): ${m.progress.done ? 'set up' : `${m.progress.percent}% set up`}`).join('\n'))];
    },
    async next_part({ module: name }) {
      const mod = await find(name);
      const part = await engine.next(mod.code);
      heard(mod.code, part.done ? null : part.title);
      if (part.done) return [text(`Everything in ${mod.code} is set up. Tell the student it is ready in Noodle.`)];
      // Only pages with nothing to read come along by themselves. The rest are there to ask for.
      const bare = part.pictures.filter((p) => p.bare).slice(0, 8);
      return [text(`${part.prompt}\n\nSend your reply with the save_part tool, as plain text without the code block marks. If a formula is jumbled or there is a figure, use look_at_page first.`), ...await pictures(bare)];
    },
    async save_part({ module: name, reply }) {
      const mod = await find(name);
      const got = await engine.save(mod.code, String(reply || ''));
      if (!got.ok) return { isError: true, content: [text(fixPrompt(got.problems, got.code || 'the one in the instructions'))] };
      heard(mod.code, null);
      return [text(got.progress.done ? `Saved. Everything in ${mod.code} is set up. Tell the student it is ready in Noodle.` : `Saved. ${mod.code} is ${got.progress.percent}% set up. Call next_part for the next part.`)];
    },
    async look_at_page({ module: name, file, page }) {
      const mod = await find(name);
      const wanted = String(file || '').split('/').at(-1).toLowerCase();
      const path = mod.paths.find((p) => p.split('/').at(-1).toLowerCase() === wanted);
      if (!path) throw new Error(`There is no file called "${file}" in ${mod.code}.`);
      return [image(await picture(path, Number(page)))];
    },
  };

  return async (name, args) => {
    try {
      if (!Object.hasOwn(tools, name)) throw new Error(`There is no tool called ${name}.`);
      const got = await tools[name](args || {});
      return Array.isArray(got) ? { content: got } : got;
    } catch (e) {
      return { isError: true, content: [text(e.message || 'That didn’t work.')] };
    }
  };
}
