// Writes the reply for one part of the setup with the free model and the matching model, which run on this Mac.
// The code does all it can by itself: it splits the files, finds the questions, weighs up the clues and checks the
// work. The free model is asked for one small thing at a time.
import { titleOf } from '../kinds.js';
import { asRanges, chapters, findQuestions, findSolutions, halves, isSlides, nameFrom, sections } from './reading.js';
import { alike, best, decide, LOOKING, lookAgain, shared, together, weigh } from './matching.js';
import * as w from './writing.js';

const ROUNDS = 3;
const line = (s) => String(s).replace(/\s*\n\s*/g, ' ').trim();
const named = (file) => titleOf(file);

// Something only the student can put right, such as a model that isn't there. The runner says so and stops.
export const halt = (why) => Object.assign(new Error(why), { why });

export const subtopicsOf = (mod) => mod.topics.filter((t) => !t.basic).flatMap((t, at) => t.subtopics.map((s) => ({ id: s.id, name: s.name, goal: s.goal || '', topic: t.name, at })));

// ask(body) gives { ok, text, letters } or { ok: false, why }. embed(texts) gives { ok, vectors }.
// page(file, n) is a page with its lines, sizes and bold. textOf(question) is a saved question's words.
// say(note) tells the student what is going on.
export function createMaker({ ask, embed, page, maths, textOf, say = () => {} }) {
  const vectors = new Map();

  // A stop in the middle of a lecture shouldn't lose an hour, so replies are kept until the part is saved.
  const kept = new Map();
  async function reply(body) {
    const key = JSON.stringify(body);
    if (!kept.has(key)) {
      let got = await ask(body);
      // The Mac was slow, or the model had only just started.
      if (!got.ok && ['busy', 'cut'].includes(got.why)) got = await ask(body);
      if (!got.ok && got.why !== 'long') throw halt(got.why);
      kept.set(key, got);
    }
    return kept.get(key);
  }
  // A reply in a fixed shape, or null when the model can't manage it.
  async function shaped(body) {
    for (const seed of [body.seed, 11]) {
      const got = await reply({ ...body, ...(seed && { seed }) });
      if (got.ok) try { return w.mended(JSON.parse(got.text)); } catch { /* Another try. */ }
    }
    return null;
  }
  // Words with maths in that Noodle can show, or `otherwise` when two tries both went wrong.
  async function written(body, otherwise) {
    for (const seed of [undefined, 11]) {
      const got = await reply({ ...body, ...(seed && { seed }) });
      const text = got.ok ? w.safe(got.text) : '';
      if (text && !maths(text).length) return text;
    }
    return otherwise;
  }
  async function vectorsOf(texts) {
    const missing = [...new Set(texts)].filter((t) => !vectors.has(t));
    if (missing.length) {
      const got = await embed(missing);
      if (!got.ok) throw halt(got.why);
      missing.forEach((t, i) => vectors.set(t, got.vectors[i]));
    }
    return texts.map((t) => vectors.get(t));
  }
  const look = async (file, from, to) => { const out = []; for (let n = from; n <= to; n += 1) out.push({ n, ...await page(file, n) }); return out; };
  const linesOf = (pages) => pages.flatMap((p) => p.lines);
  const wordsOf = (pages) => pages.map((p) => p.lines.map((l) => l.text).join('\n')).join('\n\n');
  const bareWords = (pages) => pages.reduce((n, p) => n + p.lines.reduce((m, l) => m + l.text.length, 0), 0);

  // A scan has no text in it to go by. Another way can look at the pages, so this part is left for that.
  const readable = (pages) => { if (bareWords(pages) < 40 * pages.length) throw halt('pictures'); };

  // ---------- Lectures ----------

  // Questions that another try, without the answer in sight, gets right too. The rest are dropped.
  async function quizFor(sub, pages) {
    const good = [];
    const had = [];
    for (let round = 0; round < ROUNDS && good.length < 3; round += 1) {
      const got = await shaped(w.askQuiz({ ...sub, pages, had, seed: round ? 20 + round : undefined }));
      for (const q of (got || []).map(w.tidyQuiz)) {
        had.push(q);
        if (good.length === 3 || w.quizFault(q, maths) || good.some((x) => x.ask === q.ask)) continue;
        const said = await reply(w.askCheck(q));
        if (said.ok && w.passes(q, said.text)) good.push(q);
      }
    }
    return good;
  }

  async function notes(step, mod) {
    const out = [];
    for (const part of step.parts) {
      const name = named(part.file);
      say(`Reading ${name}`);
      const pages = await look(part.file, part.from, part.to);
      readable(pages);
      const blank = pages.filter((p) => bareWords([p]) < 25);
      if (blank.length > 1) out.push(`CHECK: ${blank.length} pages of ${name} are only pictures, which this way can’t read, so look at where they went.`);
      let close = null;
      if (isSlides(pages) && pages.length > 3) {
        const got = await vectorsOf(pages.map((p) => wordsOf([p]).slice(0, 800) || 'An empty page'));
        close = got.map((v, k) => (k ? alike(got[k - 1], v) : 1));
      }
      const all = sections(pages, close);
      const real = all.filter((s) => !s.skip && !s.practice);
      for (const s of all.filter((x) => !real.includes(x))) out.push(`SKIP: ${part.label} ${s.from}-${s.to}`);
      const practice = all.filter((s) => s.practice);
      if (practice.length) out.push(`CHECK: Pages ${practice.map((s) => (s.from === s.to ? s.from : `${s.from} to ${s.to}`)).join(', ')} of ${name} are exercises or their answers, so they aren’t in a subtopic.`);
      if (!real.length) continue;

      const taken = subtopicsOf(mod).map((s) => s.name);
      const subs = [];
      for (const s of real) {
        say(`${name}: naming part ${subs.length + 1} of ${real.length}`);
        const own = nameFrom(s, isSlides(pages));
        const called = own && !taken.includes(own) ? own : '';
        const got = await shaped(w.askName({ name: called, headings: s.headings.map((h) => h.text), pages: s.words, taken }));
        const said = called || line(got?.name || s.headings[0]?.text || name);
        const sub = { ...s, name: taken.includes(said) ? `${said}, page ${s.from}` : said, goal: line(got?.goal || 'Know what these pages say.').replace(/^(?:the )?students? (?:will|can|should)(?: be able to| learn to)? (\w)/i, (_, c) => c.toUpperCase()) };
        taken.push(sub.name);
        subs.push(sub);
      }
      const parts = chapters(pages).map((c) => ({ ...c, subs: [] }));
      const before = { text: '', subs: [] };
      for (const s of subs) (parts.findLast((c) => c.page <= s.from) || before).subs.push(s);
      const carried = part.from > 1 && mod.topics.filter((t) => !t.basic).findLast((t) => t.subtopics.some((s) => s.notes.some((n) => n.file === part.file)));
      let done = 0;
      for (const c of [before, ...parts].filter((x) => x.subs.length)) {
        const topic = c.text.replace(/^(?:chapter|section|part|lecture)?\s*[\d.]+[.:]?\s+/i, '').trim();
        const got = c === before && carried ? carried.id : topic || line((await shaped(w.askTopic({ file: name, start: wordsOf(pages.slice(0, 1)), names: c.subs.map((s) => s.name) })))?.topic || name);
        out.push(`TOPIC: ${got}`);
        for (const s of c.subs) {
          done += 1;
          say(`${name}: writing and checking quiz ${done} of ${subs.length}`);
          const quiz = await quizFor(s, s.words);
          out.push(`SUBTOPIC: ${s.name}`, `GOAL: ${s.goal}`, `PAGES: ${part.label} ${s.from}-${s.to}`, ...(quiz.length ? ['QUIZ', w.quizText(quiz)] : []));
        }
      }
    }
    return { body: out.join('\n') };
  }

  // ---------- Textbooks ----------

  // For each subtopic, the run of pages most like it. The matching model does this alone.
  async function textbook(step, mod) {
    const [part] = step.parts;
    say(`Looking through ${named(part.file)}`);
    const subs = subtopicsOf(mod);
    const starts = part.starts.filter((s) => s.text.replace(/[^a-z]/gi, '').length > 3);
    if (!starts.length) return { body: 'SKIP: all' };
    const [pages, wants] = [await vectorsOf(starts.map((s) => s.text.trim())), await vectorsOf(subs.map((s) => `${s.topic}: ${s.name}. ${s.goal}`))];
    const out = [];
    const rows = wants.map((v) => pages.map((p) => alike(v, p)));
    // Taking away how alike a page is to everything leaves how alike it is to this subtopic.
    const usual = pages.map((_, k) => rows.reduce((n, r) => n + r[k], 0) / rows.length);
    subs.forEach((s, i) => {
      const own = rows[i].map((v, k) => v - usual[k]);
      const [k] = best(own);
      if (subs.length > 1 && own[k] < 0.08) return;
      let [a, b] = [k, k];
      while (a > 0 && own[a - 1] > own[k] * 0.6 && starts[k].page - starts[a - 1].page < 6) a -= 1;
      while (b < own.length - 1 && own[b + 1] > own[k] * 0.6 && starts[b + 1].page - starts[k].page < 10) b += 1;
      const to = Math.min(part.to, Math.max(starts[b].page, Math.min((starts[b + 1]?.page ?? part.to + 1) - 1, starts[b].page + 6)));
      out.push(`SUBTOPIC: ${s.id}`, `PAGES: ${part.label} ${starts[a].page}-${to}`);
    });
    if (out.length) out.push(`CHECK: The pages of ${named(part.file)} were matched by what they are about, so look at whether they fit.`);
    return { body: out.join('\n') || 'SKIP: all' };
  }

  // ---------- Questions ----------

  // Example questions for the subtopics that have none yet. They are saved, because writing them takes a while.
  async function examplesFor(mod, setup) {
    const subs = subtopicsOf(mod);
    const examples = { ...setup.examples };
    const missing = subs.filter((s) => !examples[s.id]?.length);
    for (const [i, s] of missing.entries()) {
      say(`Getting ready to match questions: ${i + 1} of ${missing.length}`);
      const got = await shaped(w.askExamples(s));
      const good = (got?.questions || []).map(line).filter((q) => q.length > 25);
      examples[s.id] = good.length ? good : [`${s.name}. ${s.goal}`];
    }
    return examples;
  }

  // Which subtopic each question belongs under: [{ top, sure, choices }], as places in the list of subtopics.
  async function match(questions, { mod, setup, file, examples }) {
    const subs = subtopicsOf(mod).map((s) => ({ ...s, examples: examples[s.id] || [] }));
    if (subs.length === 1) return questions.map(() => ({ top: 0, sure: true, choices: [0] }));
    const docs = subs.map((s) => `${s.topic}: ${s.name}. ${s.goal}`);
    const about = await vectorsOf(docs);
    const tries = await vectorsOf(subs.flatMap((s) => s.examples.map((x) => LOOKING + x.slice(0, 900))));
    let from = 0;
    const own = subs.map((s) => tries.slice(from, from += s.examples.length));
    const asked = await vectorsOf(questions.map((q) => LOOKING + q.slice(0, 900)));
    const rows = [];
    for (const [i, q] of questions.entries()) {
      say(`Choosing a subtopic for question ${i + 1} of ${questions.length}`);
      const pick = await shaped(w.askPick(subs, q));
      rows.push(weigh({ about: about.map((v) => alike(asked[i], v)), examples: own.map((list, k) => Math.max(...(list.length ? list : [about[k]]).map((v) => alike(asked[i], v)))), words: shared(q, docs), picks: pick ? [pick.best, pick.second] : [] }));
    }
    const { kind } = setup.files[file];
    const alikeFiles = Object.keys(setup.files).filter((f) => setup.files[f].kind === kind).sort((a, b) => named(a).localeCompare(named(b), 'en', { numeric: true }));
    const settled = together(rows, subs.map((s) => s.at), { alone: kind === 'paper', position: alikeFiles.length >= 4 ? (alikeFiles.indexOf(file) + 0.5) / alikeFiles.length : null });
    const out = [];
    for (const [i, row] of settled.entries()) {
      say(`Looking again at question ${i + 1} of ${questions.length}`);
      const five = best(row, 5);
      // Shuffled, so the model can't go by the order.
      const order = five.map((k, at) => [(at * 3 + i) % five.length, k]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
      const { letters } = await reply(w.askAgain(order.map((k) => subs[k]), questions[i]));
      out.push(decide(letters ? lookAgain(row, order, letters) : row));
    }
    return out;
  }

  // A worked answer, and whether a second try ended up in the same place.
  async function answer(question, { intro = '', name = '' } = {}) {
    const body = w.askAnswer({ question, intro, name });
    const [one, two] = [await reply(body), await reply({ ...body, seed: 7 })];
    const finals = [one, two].map((x) => (x.ok ? w.finalOf(x.text) : ''));
    const texts = [one, two].map((x) => (x.ok ? w.safe(w.shown(x.text)) : ''));
    const works = texts.map((t, i) => !!finals[i] && !maths(t).length);
    const use = works[0] ? 0 : works[1] ? 1 : -1;
    if (use < 0) return { text: null, agreed: false };
    let agreed = false;
    if (finals.every(Boolean)) {
      const { letters = {} } = await reply(w.askSame(question, ...finals));
      agreed = (letters.Y ?? -20) > (letters.N ?? -20);
    }
    return { text: texts[use], agreed };
  }
  const NONE = 'There is no worked answer for this one yet.';
  const doubt = (file, number, got) => (got.text
    ? `CHECK: Question ${number} of ${named(file)}: two tries at its answer didn’t agree, so it may be wrong.`
    : `CHECK: Question ${number} of ${named(file)}: no answer could be worked out for it.`);

  // When the numbers on a sheet follow no pattern, the free model points at the lines.
  async function pointed(pages) {
    const all = linesOf(pages).map((l, i) => ({ ...l, i: l.i ?? i + 1 }));
    const out = [];
    for (let at = 0; at < all.length; at += 90) {
      const got = await shaped(w.askStarts(all.slice(at, at + 90)));
      for (const q of got || []) if (q.line > (out.at(-1)?.i ?? 0)) out.push({ i: q.line, number: line(q.number) || String(out.length + 1) });
    }
    return out;
  }

  async function questions(step, mod, setup) {
    const [sheet, solutions] = step.parts;
    const name = named(sheet.file);
    say(`Reading ${name}`);
    const pages = await look(sheet.file, sheet.pages[0].n, sheet.pages.at(-1).n);
    readable(pages);
    const [front, back] = halves(pages);
    let found = findQuestions(front);
    if (!found.length) found = findQuestions(front, await pointed(front));
    found = found.filter((q) => q.lines.length && q.lines[0] <= sheet.ends);
    if (!found.length) return { body: `SKIP: all\nCHECK: No questions were found in ${name}. ` };

    const all = linesOf(pages);
    const raw = (list, from) => list.map((i) => from[i - 1].text).join('\n');
    const numbers = found.map((q) => q.number);
    const inside = back && findSolutions(pages, numbers);
    const theirs = solutions && linesOf(await look(solutions.file, solutions.from, solutions.to));
    const outside = solutions && findSolutions(await look(solutions.file, solutions.from, solutions.to), numbers);
    const intro = raw(Array.from({ length: found[0].lines[0] - 1 }, (_, i) => i + 1), all);

    const examples = await examplesFor(mod, setup);
    const typed = [];
    for (const [i, q] of found.entries()) {
      say(`${name}: typing out question ${i + 1} of ${found.length}`);
      const words = raw(q.lines, all);
      typed.push(await written(w.askTyped({ what: 'questions', raw: words.slice(0, 5000) }), w.flat(words)));
    }
    const places = await match(typed, { mod, setup, file: sheet.file, examples });
    const subs = subtopicsOf(mod);

    const out = [];
    const used = new Set();
    const use = (list) => { for (const i of list) used.add(i); return list; };
    for (const [i, q] of found.entries()) {
      const sub = subs[places[i].top];
      out.push(`QUESTION: ${q.number}`, `SUBTOPIC: ${sub.id}`, `LINES: ${asRanges(use(q.lines), 'Q')}`);
      if (!step.hold) {
        const own = outside?.get(q.number) || null;
        const here = own ? null : (q.solution.length ? q.solution : inside?.get(q.number)) || null;
        const lines = own || here;
        if (lines?.length) {
          say(`${name}: typing out solution ${i + 1} of ${found.length}`);
          const words = raw(lines, own ? theirs : all);
          if (here) use(here);
          out.push(`SOLUTION: ${asRanges(lines, own ? 'S' : 'Q')}`, 'TEXT:', typed[i], 'OFFICIAL:', await written(w.askTyped({ what: 'solutions', raw: words.slice(0, 6000) }), w.flat(words)));
          continue;
        }
        say(`${name}: working out answer ${i + 1} of ${found.length}, twice`);
        const got = await answer(typed[i], { intro, name: sub.name });
        out.push('SOLUTION: none', 'TEXT:', typed[i], 'ANSWER:', got.text || NONE);
        if (!got.agreed) out.push(doubt(sheet.file, q.number, got));
      } else out.push('TEXT:', typed[i]);
    }
    const free = all.map((_, i) => i + 1).filter((i) => i <= sheet.ends && !used.has(i));
    if (free.length) out.push(`SKIP: ${asRanges(free, 'Q')}`);

    return {
      body: out.join('\n'),
      // The ones to ask the student about, and the example questions for next time.
      also(next, now) {
        now.examples = { ...now.examples, ...examples };
        const made = new Map(next.topics.flatMap((t) => t.subtopics).flatMap((s) => s.questions).filter((q) => q.question[0].file === sheet.file).map((q) => [q.number, q]));
        const unsure = found.flatMap((q, i) => (!places[i].sure && made.has(q.number) ? [{ id: made.get(q.number).id, choices: places[i].choices.map((k) => subs[k].id) }] : []));
        now.unsure = [...(now.unsure || []), ...unsure];
      },
    };
  }

  // ---------- Answers that come later ----------

  async function solutions(step) {
    const [part] = step.parts;
    const pages = await look(part.file, part.pages[0].n, part.pages.at(-1).n);
    const all = linesOf(pages);
    const found = findSolutions(pages, step.questions.map((q) => q.number));
    const out = [];
    let i = 0;
    for (const [number, lines] of found) {
      i += 1;
      if (lines[0] > part.ends) continue;
      say(`${named(part.file)}: typing out solution ${i} of ${found.size}`);
      const words = lines.map((n) => all[n - 1].text).join('\n');
      out.push(`QUESTION: ${number}`, `SOLUTION: ${asRanges(lines, part.label)}`, 'OFFICIAL:', await written(w.askTyped({ what: 'solutions', raw: words.slice(0, 6000) }), w.flat(words)));
    }
    return { body: out.join('\n') || 'SKIP: all' };
  }

  async function answers(step, mod) {
    const out = [];
    const subs = mod.topics.flatMap((t) => t.subtopics);
    for (const [i, q] of step.questions.entries()) {
      say(`Working out answer ${i + 1} of ${step.questions.length}, twice`);
      const got = await answer(await textOf(q), { name: subs.find((s) => s.questions.some((x) => x.id === q.id))?.name });
      out.push(`QUESTION: ${q.number}`, 'ANSWER:', got.text || NONE);
      if (!got.agreed) out.push(doubt(q.question[0].file, q.number, got));
    }
    return { body: out.join('\n') };
  }

  const makers = { notes, textbook, questions, solutions, answers };
  return {
    // The reply to a part, and what else to save with it.
    async make(step, mod, setup) {
      const { body, also } = await makers[step.type](step, mod, setup);
      return { text: `REPLY: ${step.code}\n${body}\nEND`, also };
    },
    saved: () => kept.clear(),
  };
}

// The student says where an unsure question goes. What they chose helps with the next sheet, as an example.
export function choose(mod, setup, id, to, words = '') {
  const subs = mod.topics.flatMap((t) => t.subtopics);
  const from = subs.find((s) => s.questions.some((q) => q.id === id));
  const target = subs.find((s) => s.id === to);
  if (!from || !target) return;
  if (from !== target) {
    target.questions.push(from.questions.find((q) => q.id === id));
    from.questions = from.questions.filter((q) => q.id !== id);
  }
  setup.unsure = (setup.unsure || []).filter((u) => u.id !== id);
  if (words) setup.examples = { ...setup.examples, [to]: [...(setup.examples?.[to] || []), words.slice(0, 900)].slice(-12) };
}
