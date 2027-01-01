// Does one part of the setup at a time: what to send, and what to do with what comes back.
// The page gives it the PDFs and the disk, so tests can give it something else.
import { parseQuestion } from '../markdown.js';
import { emptySetup, nextStep, picturesFor, progressOf, promptFor, useReply } from './steps.js';

// Roughly how many characters of course files go in one part. Free chats cut long messages off, so pasting gets less.
// The free model reads a whole file at a time, because it is given only a little of it at once.
export const SIZES = { paste: 24000, connected: 60000, file: Infinity };

const join = (text, { official, answer }) => {
  const old = parseQuestion(text);
  const parts = [['Question', old.question], ['Official answer', official ?? old.official], ['Answer', answer ?? old.answer]];
  return `${parts.filter(([, t]) => t).map(([name, t]) => `# ${name}\n\n${t}`).join('\n\n')}\n`;
};

// disk: { read(code) -> { mod, setup }, text(code, file), write(code, { mod, setup, texts }) }
export function createEngine({ disk, pdf, maths, guide, changed = () => {} }) {
  // One thing at a time, so Claude and the page can't write over each other.
  let queue = Promise.resolve();
  const inTurn = (fn) => (...args) => {
    const run = queue.then(() => fn(...args));
    queue = run.catch(() => {});
    return run;
  };
  const tools = (size) => ({ ...pdf, size });
  const open = async (code) => {
    const { mod, setup } = await disk.read(code);
    return { mod, setup: setup || emptySetup() };
  };
  // Part of a question's text, such as its answer, goes into what is there already.
  const whole = async (code, texts) => {
    const out = {};
    for (const [file, text] of Object.entries(texts)) out[file] = typeof text === 'string' ? text : join(await disk.text(code, file), text);
    return out;
  };

  return {
    next: inTurn(async (code, size = SIZES.connected) => {
      const { mod, setup } = await open(code);
      const step = await nextStep(mod, setup, tools(size));
      const progress = progressOf(mod, setup);
      if (!step) return { done: true, progress };
      const prompt = await promptFor(step, mod, await guide(), async (q) => parseQuestion(await disk.text(code, `questions/${q.id}.md`)).question);
      return { code: step.code, title: step.title, type: step.type, prompt, pictures: picturesFor(step), files: [...new Set(step.parts.map((p) => p.file))], progress };
    }),
    // The next part itself, for something that writes its reply with code.
    look: inTurn(async (code, size) => {
      const { mod, setup } = await open(code);
      return { step: await nextStep(mod, setup, tools(size)), mod, setup, progress: progressOf(mod, setup) };
    }),
    // The part is worked out again from what is saved, so a reply can come long after its prompt, even after a restart.
    // `also(mod, setup)` can add to what is saved with it, and `fewer` lets a quiz have less than three questions.
    save: inTurn(async (code, reply, size = SIZES.connected, { also, fewer = false } = {}) => {
      const { mod, setup } = await open(code);
      const step = await nextStep(mod, setup, tools(size));
      if (!step) return { ok: false, problems: ['Everything in this module is already done.'] };
      const got = await useReply(step, reply, mod, setup, { ...pdf, maths, fewer });
      if (got.problems) return { ok: false, problems: got.problems, code: step.code };
      also?.(got.mod, got.setup);
      await disk.write(code, { mod: got.mod, setup: got.setup, texts: await whole(code, got.texts) });
      await changed(code, got.carry);
      return { ok: true, title: step.title, progress: progressOf(got.mod, got.setup) };
    }),
    // For anything else that changes a module, such as adding files: `edit` gets { mod, setup, texts } and may change them.
    edit: inTurn(async (code, edit) => {
      const now = { ...await open(code), texts: {} };
      await edit(now);
      await disk.write(code, { ...now, texts: await whole(code, now.texts) });
      await changed(code, []);
    }),
  };
}

// What to send back when a reply has mistakes in it.
export const fixPrompt = (problems, code) => `Noodle couldn't use that reply. Please fix this and send the whole reply again, in one code block from REPLY: ${code} to END:\n\n${problems.slice(0, 25).map((p) => `- ${p}`).join('\n')}${problems.length > 25 ? `\n- and ${problems.length - 25} more like these` : ''}`;
