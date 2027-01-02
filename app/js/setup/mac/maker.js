// Writes the reply for one part of the setup with the free model and the matching model, which run on this Mac.
// The code does all it can by itself: it splits the files, finds the questions, weighs up the clues and checks the
// work. The free model is asked for one small thing at a time.
import { keepsCode, withCode, withoutCode } from '../code.js';
import { onlyFinals, reaches } from './finals.js';
import { withItsCode } from './listings.js';
import { titleOf } from '../kinds.js';
import { workOut } from './answering.js';
import { solveGame } from './games.js';
import { asRanges, chapters, assessedPart, findQuestions, findSolutions, halves, isSlides, mainQuestions, nameFrom, sections, titleFrom } from './reading.js';
import { alike, best, decide, LOOKING, lookAgain, placeIn, shared, together, weigh } from './matching.js';
import { nearest, wordy } from './course.js';
import { halt } from './talk.js';
import * as w from './writing.js';

const ROUNDS = 3;
const line = (s) => String(s).replace(/\s*\n\s*/g, ' ').trim();
const named = (file) => titleOf(file);

export const subtopicsOf = (mod) => mod.topics.filter((t) => !t.basic).flatMap((t, at) => t.subtopics.map((s) => ({ id: s.id, name: s.name, goal: s.goal || '', topic: t.name, at })));

// This is the first pass, so that the module can be used soon. What it writes is marked `unchecked`, and checks.js looks at it later.
// `talk` asks the free model, as in talk.js. embed(texts) gives { ok, vectors }.
// page(file, n) is a page with its lines, sizes and bold. textOf(question) is a saved question's words.
// say(note) tells the student what is going on.
export function createMaker({ talk, embed, page, maths, textOf, say = () => {} }) {
  const { reply, shaped, written } = talk;
  const vectors = new Map();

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

  // Pages with next to no words on them leave nothing to go by. They are kept whole, and the rest of the module goes on.
  const wordless = (pages) => bareWords(pages) < 40 * pages.length;
  // Pages that two readers made different things of.
  const doubtful = (pages, name) => {
    const list = pages.filter((p) => p.doubt).map((p) => p.n);
    return list.length ? [`CHECK: ${list.length === 1 ? `Page ${list[0]}` : `Pages ${list.join(', ')}`} of ${name} ${list.length === 1 ? 'was' : 'were'} hard to read, so compare what Noodle wrote from ${list.length === 1 ? 'it' : 'them'} with the page.`] : [];
  };

  const raw = (list, from) => list.map((i) => from[i - 1].text).join('\n');
  // Some lines of a file as text with its maths written out. A scan was typed out already, when it was read, and plain words need
  // nobody to type them.
  async function typed(what, list, pages) {
    const from = linesOf(pages);
    const ready = pages.every((p) => p.careful) ? w.safe(w.asRead(list.map((i) => from[i - 1].text))) : '';
    if (ready && !maths(ready).length) return ready;
    const { lines, blocks } = withoutCode(list.map((i) => from[i - 1]));
    const back = (text) => withCode(text, blocks.map(w.safe));
    const words = lines.map((l) => l.maths || l.text).join('\n');
    const plain = lines.map((l) => l.text);
    if (!lines.some((l) => l.maths) && w.isPlain(lines.filter((l) => !l.held).map((l) => l.text).join('\n'))) return back(w.asRead(plain));
    const said = await written(w.askTyped({ what, raw: words.slice(0, what === 'questions' ? 5000 : 6000), code: blocks.length }), w.flat(plain.join('\n')), (text) => w.invents(text, words) || !keepsCode(text, blocks));
    return back(pages.some((p) => p.scan) ? said : w.level(said, words));
  }

  // ---------- Lectures ----------

  // Three questions with nothing plainly wrong with them.
  async function quizFor(sub, pages) {
    const good = [];
    const had = [];
    for (let round = 0; round < ROUNDS && good.length < 3; round += 1) {
      const got = await shaped(w.askQuiz({ ...sub, pages, had, seed: round ? 20 + round : undefined }));
      for (const q of (got || []).map((x) => withItsCode(w.tidyQuiz(x), pages))) {
        had.push(q);
        if (good.length < 3 && !w.quizFault(q, maths) && !good.some((x) => w.sameIdea(x, q))) good.push({ ...q, why: w.onlyRight(q) });
      }
    }
    return good;
  }

  // What is in a file, without asking any model, to say how long it will take.
  function count(pages, kind) {
    if (kind === 'notes' || kind === 'textbook') return { parts: wordless(pages) ? 1 : sections(pages).filter((s) => !s.skip && !s.practice).length };
    if (kind === 'solutions') {
      const all = linesOf(pages);
      const its = findQuestions(pages).map((q) => q.number);
      const each = [...findSolutions(pages, its.length > 2 ? its : Array.from({ length: 40 }, (_, i) => String(i + 1))).values()];
      return { solved: each.length, brief: each.filter((list) => onlyFinals(raw(list, all))).length };
    }
    const [front, back] = halves(pages);
    const found = findQuestions(front);
    const answered = back ? findSolutions(pages, found.map((q) => q.number)).size : found.filter((q) => q.solution.length).length;
    return { questions: found.length, solved: answered };
  }

  async function notes(step, mod) {
    const out = [];
    const whole = [];
    for (const part of step.parts) {
      const name = named(part.file);
      say(`Reading ${name}`);
      const pages = await look(part.file, part.from, part.to);
      const carried = part.from > 1 && mod.topics.filter((t) => !t.basic).findLast((t) => t.subtopics.some((s) => s.notes.some((n) => n.file === part.file)));
      if (wordless(pages)) {
        whole.push(carried ? `${name}, page ${part.from}` : name);
        out.push(`TOPIC: ${carried ? carried.id : name}`, `SUBTOPIC: ${whole.at(-1)}`, 'GOAL: Work through these pages.', `PAGES: ${part.label} ${part.from}-${part.to}`,
          `CHECK: ${name} has almost no words that Noodle can read, so it’s one subtopic with no quiz.`);
        continue;
      }
      out.push(...doubtful(pages, name));
      const blank = pages.filter((p) => bareWords([p]) < 25);
      if (blank.length > 1) out.push(`CHECK: ${blank.length} pages of ${name} are only pictures, which this way can’t read, so look at where they went.`);
      const slides = isSlides(pages) && pages.length > 3;
      const all = sections(pages, slides ? await vectorsOf(pages.map((p) => wordsOf([p]).slice(0, 800) || 'An empty page')) : null);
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
        const sub = { ...s, name: taken.includes(said) ? `${said}, page ${s.from}` : said, goal: line(got?.goal || 'Know what these pages say.').replace(/^(?:(?:the )?students?|you) (?:will|can|should)(?: be able to| learn to)? (\w)/i, (_, c) => c.toUpperCase()) };
        taken.push(sub.name);
        subs.push(sub);
      }
      const parts = chapters(pages).map((c) => ({ ...c, subs: [] }));
      const before = { text: '', subs: [] };
      for (const s of subs) (parts.findLast((c) => c.page <= s.from) || before).subs.push(s);
      let done = 0;
      for (const c of [before, ...parts].filter((x) => x.subs.length)) {
        const topic = c.text.replace(/^(?:chapter|section|part|lecture)?\s*[\d.]+[.:]?\s+/i, '').trim();
        // A title over several parts is the name of them all.
        const title = c === before && subs.length > 1 ? (titleFrom(real[0]) || titleFrom({ headings: pages[0].lines.slice(0, 8) })).replace(/^\p{Ll}/u, (x) => x.toUpperCase()) : '';
        const got = c === before && carried ? carried.id : topic || title || line((await shaped(w.askTopic({ file: name, start: wordsOf(pages.slice(0, 1)), names: c.subs.map((s) => s.name) })))?.topic || name);
        out.push(`TOPIC: ${got}`);
        for (const s of c.subs) {
          done += 1;
          say(`${name}: writing quiz ${done} of ${subs.length}`);
          const quiz = await quizFor(s, s.words);
          out.push(`SUBTOPIC: ${s.name}`, `GOAL: ${s.goal}`, `PAGES: ${part.label} ${s.from}-${s.to}`, ...(quiz.length ? ['QUIZ', w.quizText(quiz)] : []));
        }
      }
    }
    const old = new Set(mod.topics.flatMap((t) => t.subtopics).map((s) => s.id));
    return { body: out.join('\n'), also: (next) => { for (const s of subtopicsOf(next)) if (!old.has(s.id) && !whole.includes(s.name)) find(next, s.id).unchecked = true; } };
  }
  const find = (mod, id) => mod.topics.flatMap((t) => t.subtopics).find((s) => s.id === id);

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
    const others = Object.keys(setup.files).filter((f) => setup.files[f].kind === kind).map(named);
    const settled = together(rows, subs.map((s) => s.at), { alone: kind === 'paper', position: placeIn(named(file), others) });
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

  // What the course says about a question of words, from the pages of its subtopic.
  async function pagesFor(question, sub) {
    if (!sub?.notes?.length || !question || !wordy(question)) return '';
    const pages = [];
    for (const n of sub.notes) pages.push(...await look(n.file, ...n.pages));
    return nearest(pages.map((p) => wordsOf([p])), question);
  }

  // A worked answer and whether it still has to be checked, or null when two tries gave none that can be shown. What can be
  // worked out with arithmetic is, and needs no check.
  async function answer(question, { intro = '', before = '', sub } = {}) {
    const solved = await solveGame(question, { talk, maths });
    if (solved) return { text: solved, check: false };
    let kept = null;
    const [name, pages] = [sub?.name || '', await pagesFor(question, sub)];
    for (const seed of [undefined, 11]) {
      const { text, final, slip } = await workOut({ reply, maths }, { question, intro, before, name, pages }, seed);
      if (!text || !final) continue;
      if (!slip) return { text, check: true };
      kept ??= { text, check: true };
    }
    return kept;
  }
  // The working for an official answer that has none, or '' when it can't be made to come to the same.
  async function working(question, official, { intro = '', before = '', sub } = {}) {
    if (!question || !onlyFinals(official)) return '';
    const [name, pages] = [sub?.name || '', await pagesFor(question, sub)];
    for (const seed of [undefined, 11, 23]) {
      const { text, final, slip } = await workOut({ reply, maths }, { question, intro, before, name, pages }, seed);
      if (!text || !final || slip) continue;
      const number = reaches(final, official);
      if (number === false) continue;
      if (number === null) { const { letters = {} } = await reply(w.askSame(question, official, final)); if ((letters.Yes ?? -20) <= (letters.No ?? -20)) continue; }
      return text;
    }
    return '';
  }
  const NONE = 'There is no worked answer for this one yet.';
  const missing = (file, number) => `CHECK: Question ${number} of ${named(file)}: no answer could be worked out for it.`;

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
    if (wordless(pages)) return { body: `SKIP: all\nCHECK: ${name} has almost no words that Noodle can read, so none of its questions were added.` };
    const [front, back] = halves(pages);
    const due = step.hold === 'due';
    let found = findQuestions(front, due ? mainQuestions(front) : null);
    if (!found.length) found = findQuestions(front, await pointed(front));
    found = found.filter((q) => q.lines.length && q.lines[0] <= sheet.ends);
    if (!found.length) return { body: `SKIP: all\nCHECK: No questions were found in ${name}. ` };

    const all = linesOf(pages);
    const numbers = found.map((q) => q.number);
    const inside = back && findSolutions(pages, numbers);
    const answered = solutions && await look(solutions.file, solutions.from, solutions.to);
    const outside = answered && findSolutions(answered, numbers);
    const intro = raw(Array.from({ length: found[0].lines[0] - 1 }, (_, i) => i + 1), all);

    const examples = await examplesFor(mod, setup);
    const texts = [];
    for (const [i, q] of found.entries()) {
      say(`${name}: typing out question ${i + 1} of ${found.length}`);
      texts.push(await typed('questions', q.lines, pages));
    }
    const before = w.leansOn(found.map((q, i) => ({ number: q.number, text: texts[i] })));
    const places = await match(texts, { mod, setup, file: sheet.file, examples });
    const subs = subtopicsOf(mod);

    const out = doubtful(pages, name);
    if (!due && assessedPart(front)) out.push(`CHECK: ${name} has assessed questions as well. They were left out, so that nothing answers work you still have to hand in.`);
    const used = new Set();
    const whole = (sub) => mod.topics.flatMap((t) => t.subtopics).find((s) => s.id === sub.id);
    const fresh = new Set();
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
          if (here) use(here);
          const official = await typed('solutions', lines, own ? answered : pages);
          say(`${name}: working out answer ${i + 1} of ${found.length}`);
          const extra = await working(texts[i], official, { intro, before: before[i], sub: whole(sub) });
          out.push(`SOLUTION: ${asRanges(lines, own ? 'S' : 'Q')}`, 'TEXT:', texts[i], 'OFFICIAL:', official, ...(extra ? ['ANSWER:', extra] : []));
          continue;
        }
        say(`${name}: working out answer ${i + 1} of ${found.length}`);
        const got = await answer(texts[i], { intro, before: before[i], sub: whole(sub) });
        out.push('SOLUTION: none', 'TEXT:', texts[i], 'ANSWER:', got?.text || NONE);
        if (got?.check) fresh.add(q.number);
        if (!got) out.push(missing(sheet.file, q.number));
      } else out.push('TEXT:', texts[i]);
    }
    const free = all.map((_, i) => i + 1).filter((i) => i <= sheet.ends && !used.has(i));
    if (free.length) out.push(`SKIP: ${asRanges(free, 'Q')}`);

    return {
      body: out.join('\n'),
      // The ones to ask the student about, and the example questions for next time.
      also(next, now) {
        now.examples = { ...now.examples, ...examples };
        // The checks need the top of the sheet too.
        if (intro.trim()) now.intros = { ...now.intros, [sheet.file]: intro.slice(0, 1200) };
        const made = new Map(next.topics.flatMap((t) => t.subtopics).flatMap((s) => s.questions).filter((q) => q.question[0].file === sheet.file).map((q) => [q.number, q]));
        for (const n of fresh) if (made.has(n)) made.get(n).unchecked = true;
        for (const [i, q] of found.entries()) if (before[i] && made.has(q.number)) now.before = { ...now.before, [made.get(q.number).id]: before[i] };
        const unsure = found.flatMap((q, i) => (!places[i].sure && made.has(q.number) ? [{ id: made.get(q.number).id, choices: places[i].choices.map((k) => subs[k].id) }] : []));
        now.unsure = [...(now.unsure || []), ...unsure];
      },
    };
  }

  // ---------- Answers that come later ----------

  async function solutions(step, mod, setup) {
    const [part] = step.parts;
    const pages = await look(part.file, part.pages[0].n, part.pages.at(-1).n);
    const found = findSolutions(pages, step.questions.map((q) => q.number));
    const out = [];
    let i = 0;
    for (const [number, lines] of found) {
      i += 1;
      if (lines[0] > part.ends) continue;
      say(`${named(part.file)}: typing out solution ${i} of ${found.size}`);
      const official = await typed('solutions', lines, pages);
      const q = step.questions.find((x) => x.number === number);
      const extra = q && onlyFinals(official) ? await working(await textOf(q), official, { intro: setup?.intros?.[q.question[0].file], before: setup?.before?.[q.id] }) : '';
      out.push(`QUESTION: ${number}`, `SOLUTION: ${asRanges(lines, part.label)}`, 'OFFICIAL:', official, ...(extra ? ['ANSWER:', extra] : []));
    }
    return { body: out.join('\n') || 'SKIP: all' };
  }

  async function answers(step, mod, setup) {
    const out = [];
    const subs = mod.topics.flatMap((t) => t.subtopics);
    const fresh = new Set();
    for (const [i, q] of step.questions.entries()) {
      say(`Working out answer ${i + 1} of ${step.questions.length}`);
      const got = await answer(await textOf(q), { intro: setup?.intros?.[q.question[0].file], before: setup?.before?.[q.id], sub: subs.find((s) => s.questions.some((x) => x.id === q.id)) });
      out.push(`QUESTION: ${q.number}`, 'ANSWER:', got?.text || NONE);
      if (got?.check) fresh.add(q.id);
      if (!got) out.push(missing(q.question[0].file, q.number));
    }
    return { body: out.join('\n'), also: (next) => { for (const q of next.topics.flatMap((t) => t.subtopics).flatMap((s) => s.questions)) if (fresh.has(q.id)) q.unchecked = true; } };
  }

  const makers = { notes, textbook, questions, solutions, answers };
  return {
    count,
    // The reply to a part, and what else to save with it.
    async make(step, mod, setup) {
      const { body, also } = await makers[step.type](step, mod, setup);
      return { text: `REPLY: ${step.code}\n${body}\nEND`, also };
    },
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
