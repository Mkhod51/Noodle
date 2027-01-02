// What the free model is asked when it sets up a module, and what is done with its replies before anything is kept.
// It is a small model, so it only ever gets one small thing to do at a time. `kind` is for timing them, see ../pace.js.
import { noCode } from '../code.js';
import { readReply } from '../reply.js';
import { stretches } from './course.js';
import { parted, wantsCode } from './listings.js';
import { agree, chances, worth, wrongOrder, wrongSums } from './sums.js';
import { dollared, powers } from './typed.js';

const text = (most) => ({ type: 'string', maxLength: most });
const shape = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const list = (items, n) => ({ type: 'array', minItems: n, maxItems: n, items });
const say = (user) => [{ role: 'user', parts: [{ text: user }] }];

const MATHS = 'Maths is LaTeX between single dollar signs. Formulas in the text were jumbled when they were taken out of a PDF: work out what each must be. What was raised or lowered is marked ^{ } and _{ }, and anything without a mark was neither.';
const line = (s) => String(s).replace(/\s*\n\s*/g, ' ').trim();

// ---------- Lectures ----------

export const askName = ({ name, headings, pages, taken }) => ({
  kind: 'name',
  system: 'You name the parts of a lecture for a study app. A name is a noun phrase of 2 to 7 words, such as "Inverse of a matrix", specific to this part. It never starts with a verb such as Define or Understand. A goal is one sentence, under 25 words, that starts with a verb and says what a student can do after this part.',
  messages: say(`PAGES\n${pages.slice(0, 3600)}\n\nHEADINGS\n${[...new Set(headings)].slice(0, 12).map((h) => h.slice(0, 90)).join('\n') || 'None.'}\n\n${name ? `This part is called "${name}". Write its goal.` : `${taken.length ? `These names are for other parts: ${taken.slice(-12).join('; ')}.\n\n` : ''}Name this part by what is new in it, and write its goal.`}`),
  schema: shape({ ...(!name && { name: text(80) }), goal: text(220) }),
  most: 160,
});

export const askTopic = ({ file, start, names }) => ({
  kind: 'topic',
  system: 'You name lectures for a study app. A name is 1 to 6 words and says what the lecture is about. Leave out the module’s name, week and lecture numbers, dates and people.',
  messages: say(`FILE: ${file}\n\nHOW IT STARTS\n${start.slice(0, 500)}\n\nITS PARTS\n${names.join('\n')}\n\nName the lecture.`),
  schema: shape({ topic: text(70) }),
  most: 60,
});

// ---------- Quizzes ----------

export const askQuiz = ({ name, goal, pages, had = [], seed }) => ({
  kind: 'quiz',
  system: `You write quizzes for students from lecture pages. ${MATHS}\n\nPAGES\n${stretches(pages, 6000, seed > 20 ? seed - 20 : 0)}`,
  messages: say(`Write exactly three multiple choice questions on "${name}"${goal ? ` (${goal})` : ''}. Each is about a different idea from the pages. It tests an idea, a condition or a small calculation, makes sense without the pages, and has one right choice and three wrong ones that are real mistakes. Every choice is under 15 words, and the right one is no longer or more careful than the wrong ones. Write every choice out in full, never as a letter such as A or B. "why" explains the answer to the student in one or two sentences.${/```/.test(pages) ? ' When a question is about code on the pages, say which by a name in it. The code is shown under your question.' : ''}${had.length ? `\n\nAsk something different from these:\n${had.map((q) => `- ${parted(q.ask)[0].slice(0, 160)}`).join('\n')}` : ''}`),
  schema: list(shape({ ask: text(500), right: text(220), wrong: list(text(220), 3), why: text(450) }), 3),
  most: 1500,
  seed,
});

const LETTERS = 'ABCD';
// Where the right choice stands when the question is checked. It moves about from question to question and from try to try,
// so always saying the same letter doesn't pass.
const place = (q, seed = 0) => ([...q.ask].reduce((n, c) => (n * 31 + c.codePointAt(0)) % 9973, 7) + seed) % 4;
const laidOut = (q, seed = 0) => { const all = q.wrong.map((_, i) => q.wrong[(i + seed) % q.wrong.length]); all.splice(place(q, seed), 0, q.right); return all; };

// Somebody who hasn't seen the answer tries the question, and judges every choice.
// `pages` are for a question about what they say, which can't be known without them.
export const askCheck = (q, seed, pages = '') => ({
  kind: 'check',
  system: 'You check multiple choice questions for a university quiz. ' + (pages ? 'The pages it is about come first: go by them, and never assume that the question is right. ' : '') + 'Solve the question yourself first. Then judge every choice in turn: is it a correct answer to the question as written? Use at most 120 words in all. Zero, one or several choices may be correct. The last line must be "CORRECT:" followed by the letters of all correct choices, or "CORRECT: none".',
  messages: say(`${pages && `PAGES\n${pages}\n\nQUESTION\n`}${q.ask}\n\n${laidOut(q, seed).map((c, i) => `${LETTERS[i]}. ${c}`).join('\n')}`),
  most: 700,
  seed,
});

export function passes(q, reply, seed) {
  const said = [...reply.matchAll(/CORRECT:?\**:?\s*([^\n]*)/g)].at(-1)?.[1];
  return said !== undefined && [...new Set(said.match(/\b[A-D]\b/g) || [])].join('') === LETTERS[place(q, seed)];
}

// Leans on something only the pages show. Tables, pages and sections are often what a question is about, as in a database or
// a law, so those count only when they are pointed at.
const PAGE = /\b(the|this|our|above|previous|provided|given)\s+([\w'’-]+\s+){0,5}(example|scenario|case study|passage|lecture|notes|slides?)\b|\b(in|from|by|to) the text\b|\b(this|our|above|previous|provided|given) (table|figure|page|text)\b|\bthe (table|figure|page|graph|diagram) (above|below|shown|provided|given)\b|\b(theorem|example|definition|figure|table)\s+\d+\.\d|\b(example|figure)\s+\d|\b(as described|described above|as (shown|defined|discussed) (in|above)|example provided)\b/i;
// "What is the distance in this graph?", with no graph in the question.
const THING = /\b(?:this|the (?:given|above|following|shown))\s+(?:\w+\s+)?(graph|network|tree|diagram|matrix|circuit|game|dataset|data|list|array|table)\b/i;
const unseen = (ask) => { const m = THING.exec(ask); return !!m && !/[\d$`[{]/.test(ask) && !ask.slice(0, m.index).toLowerCase().includes(m[1].toLowerCase()); };
const THINKING = /\bwait,|\b(let me|let's|correction|re-?calculate|none of the options|but the question asks)\b/i;
// A formula read out loud, such as "n times n minus 1".
const SPOKEN = /\b(?!a\b|i\b)[a-z]\s+(times|minus|plus|squared|cubed|divided by)\b|\b(minus|plus|divided by)\s+(?!a\b|i\b)[a-z]\b/i;
const plain = (s) => s.toLowerCase().replace(/\s+|\$|\\left|\\right|\.$/g, '');
// Three lots of numbers for the letters. What agrees on all of them is the same thing written another way.
const TRIES = [5, 3, 8].map((by, k) => (name) => 2 + (([...name].reduce((n, c) => n * 7 + c.codePointAt(0), k) * by) % 11));
// Capitals are often matrices or sets, where the order counts.
const ordered = (t) => new Set(t.replace(/\\[a-z]+/gi, '').match(/[A-Z]/g) || []).size > 1;
// An equation is its sides, without the name it may start with, as in "x = 5".
function worths(choice) {
  const sides = choice.replace(/\$/g, '').split('=');
  const odds = sides.map(chances);
  if (odds.some(Boolean)) return sides.map((x, k) => odds[k] || TRIES.map(() => worth(`$${x}$`)));
  if (ordered(choice)) return [];
  return (sides.length > 1 ? sides.map((x) => `$${x}$`) : [choice]).filter((x, k) => k || sides.length < 2 || !/^\W*[a-z](_\{?\w\}?)?(\(\w\))?\W*$/i.test(x)).map((x) => TRIES.map((letters) => worth(x, letters)));
}
function equal(a, b) {
  const [x, y] = [worths(a), worths(b)];
  const same = (p, q) => !!p && !!q && p.every((v, i) => v !== null && q[i] !== null && Math.abs(v - q[i]) < 1e-9 * Math.max(1, Math.abs(v)));
  return x.length > 1 && y.length > 1 ? same(x[0], y[0]) && same(x.at(-1), y.at(-1)) : same(x.at(-1), y.at(-1));
}
// Whether two final answers are the same, or null when that can't be told without asking: word for word, or as numbers.
export function sameFinal(a, b) {
  const [one, two] = [a, b].map((t) => t.toLowerCase().replace(/\*\*|\\(?:text|mathrm|left|right)\b|\.(?!\d)|[^\p{L}\d.<>=+\-*/^\\]/gu, ''));
  if (one && one === two) return true;
  // With more than one "=" there is more than one thing to compare.
  const [x, y] = [a, b].map((t) => t.replace(/[*_]{2}/g, '').replace(/\$/g, '').split('=')).map((sides) => (sides.length > 2 ? 'both' : sides.at(-1).trim()));
  const [v, n] = [x, y].map((t) => worth(`$${t}$`));
  return v === null || n === null ? null : agree([x, v], [y, n]);
}
// Wrong choices that are equal to each other do no harm.
const alsoRight = (q) => q.wrong.some((c) => equal(q.right, c));

// Whether two questions on a quiz are about the same thing, so that one of them is enough.
const gist = (text) => new Set((text.toLowerCase().replace(/\$[^$]*\$/g, ' ').match(/[a-z]{3,}/g) || []).filter((x) => !/^(the|and|for|from|that|this|with|which|what|when|where|how|many|does|has|have|are|following|statements?|best|correct(ly)?|describes?|true|about|must|each|every|represents?|specific|exact)$/.test(x)).map((x) => x.replace(/(ies|ing|ed|es|s|e)$/, '')));
const within = (a, b) => { const [x, y] = [gist(a), gist(b)].sort((p, q) => p.size - q.size); return [...x].filter((t) => y.has(t)).length / (x.size || 1); };
const numbers = (text) => new Set(text.match(/\d+(?:\.\d+)?/g) || []);
export function sameIdea(one, two) {
  // Two questions on the same code can be different ones, and the same words about other code are another question.
  const [[x1, code1], [x2, code2]] = [one, two].map((q) => parted(q.ask));
  if (code1 && code2 && code1 !== code2) return false;
  const [a, b] = [{ ...one, ask: x1 }, { ...two, ask: x2 }];
  const x = gist(a.ask).size < gist(b.ask).size ? gist(a.ask) : gist(b.ask);
  const share = within(a.ask, b.ask);
  const bones = (q) => q.ask.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (code1 && code1 === code2 && bones(a) === bones(b)) return true;
  if (bones(a) === bones(b) && (x.size > 2 || /\d|\$/.test(a.ask))) return true;
  // The same made-up story, with the same numbers in it.
  const [n, m] = [numbers(a.ask), numbers(b.ask)];
  if (n.size > 1 && n.size === m.size && [...n].every((d) => m.has(d)) && share >= 0.5) return true;
  // Nearly the same question, with nearly the same answer.
  if (x.size >= 4 && share >= 0.65 && within(a.right, b.right) >= 0.5 && Math.min(gist(a.right).size, gist(b.right).size) > 1) return true;
  const longer = Math.min(gist(a.right).size, gist(b.right).size) > 1 && within(a.right, b.right) === 1;
  if (plain(a.right) === plain(b.right) || equal(a.right, b.right) || longer) return share >= 0.5;
  return x.size > 2 && share === 1 && !/\b(following|statements?)\b/i.test(`${a.ask} ${b.ask}`) && !/\d/.test(`${a.right}${b.right}`);
}

// What can be seen to be wrong with a quiz question without knowing the subject. `maths` is mathsProblems.
export function quizFault(q, maths) {
  const all = [q.right, ...q.wrong];
  const same = (list_) => new Set(list_).size < list_.length;
  if (!q.ask || !q.why || all.some((c) => !c)) return 'empty';
  if (same(all.map(plain)) || alsoRight(q)) return 'same';
  if (PAGE.test(parted(q.ask)[0]) || unseen(q.ask) || wantsCode(q.ask)) return 'page';
  if (THINKING.test(`${q.ask} ${q.why}`)) return 'thinking';
  if (wrongOrder(q.why) || wrongSums(q.why).length) return 'sums';
  if ([q.ask, q.why, ...all].some((t) => bare(t) || maths(t).length) || all.some((c) => SPOKEN.test(c))) return 'maths';
  return null;
}

// Whether there is LaTeX outside the dollars, which would show as it is typed.
export const bare = (words) => /\\[a-z]{2,}/i.test(noCode(words).replace(/\$\$[^$]*\$\$|\$[^$]*\$/g, ''));
// A choice that is only maths often comes without its dollars, and with its powers typed, such as 3x^2 cos(x^10).
const NAMED = /\b(arcsin|arccos|arctan|sin|cos|tan|ln|log|exp)\b/g;
const POWER = /\^(?:\(([^()]*)\)|(-?[\d.]{2,}|-\w))/g;
function dollars(choice) {
  const latex = bare(choice);
  // A formula in letters, such as n(n-1)/2 or |V| - 1, and not 5 m/s or C++.
  const formula = /[a-z]/i.test(choice) && /[\w)|]\s*[-+*/=(]\s*[\w(|]/.test(choice) && !/\d\s+[a-z]|[a-z]{2}|[^\x20-\x7e]/i.test(choice.replace(NAMED, '('));
  if (choice.includes('$') || !(latex || formula || /[\w)}]\^[\w({-]/.test(choice))) return choice;
  const words = choice.replace(/\\text\{[^}]*\}|\\[a-z]+/gi, '').replace(NAMED, '');
  if (/[a-z]{3,}/i.test(words)) return choice;
  return `$${latex ? choice : choice.replace(NAMED, '\\$1').replace(/\s*\*\s*/g, ' \\cdot ').replace(POWER, (_, a, b) => `^{${a ?? b}}`)}$`;
}
// Some models add to a wrong choice the reason it is wrong, which would give the answer away.
// So does saying how each was worked out, as in "500 J, obtained by multiplying the mass as well".
const noReason = (choice) => choice.replace(/ [-–—] (?:This|It|Because|Incorrect|Wrong)\b.{10,}$/, '')
  .replace(/^(.*\d.*?),? (?:which (?:is|was) )?(?:found|calculated|obtained|computed|worked out) (?:by|from|using|as) .{8,}$/, '$1').replace(/^The [a-z ]{3,40} (?:is|are) (?=[-\d$][^,;]{0,40}$)/, '');
// A name with an index, such as K_4 or a_{ij}, in the middle of a sentence and without its dollars.
const indexed = (words) => powers(words).split(/(\$\$[^$]*\$\$|\$[^$]*\$|`[^`]*`)/).map((part, k) => (k % 2 ? part : part.replace(/(?<![\w\\{^])([A-Za-z](?:_(?:[A-Za-z\d]|\{[\w, ]{1,8}\}))+)(?![\w{}^(])/g, '$$$1$$'))).join('');
const tidyChoice = (choice) => indexed(dollars(noReason(line(choice)).replace(/^([-\d.,]*\d)\.$/, '$1')));
// When the right one is only a number or a formula, a wrong one is too, without the words after it.
const wordless = (choice) => !/[a-z]{3,}/i.test(choice.replace(/\$[^$]*\$|\\[a-z]+/gi, '').replace(NAMED, ''));
const noWords = (choice) => choice.replace(/^(\$[^$]+\$|[^\s,;:(]+(?: [-\d.]+)*)\s*(?:[,;:(]|\s[-–—]\s|(?=\b(?:because|since)\b))\s*[a-z]{2,}\s.{8,}$/i, '$1');
// Some write the choices, and even the answer, inside the question as well.
const noChoices = (ask) => ask.replace(/(\S.{15,}?)\s*\b(?:Choices|Options|(?:Right |Correct )?[Aa]nswers?|Why|Explanation)\s*:.*$/, '$1');
// A student who reads the reason isn't looking at the text it was written from.
const SOURCE = '(?:text|section|notes?|lecture|passage|slides?|pages?|material|document)';
const ownWords = (why) => why.replace(new RegExp(`(^|[.;] )(?:the (?:provided |given )?${SOURCE} (?:explicitly |clearly )?(?:states?|says?|explains?|notes?|describes?|mentions?|defines?|shows?|specif(?:y|ies)) that|(?:according to|as (?:stated|described|explained|mentioned|noted|shown) in) (?:the|this) (?:provided |given )?${SOURCE}(?: (?:['‘“"][^'’”"]*['’”"]|on [^,]{3,40}))?,?) (\\S)`, 'gi'), (_, start, c) => start + c.toUpperCase());
// What a reason says about the right answer, without what it says about the others, which is where small models slip.
export function onlyRight(q) {
  const others = q.wrong.map(plain).filter((c) => c.length > 1 && !plain(`${q.ask} ${q.right}`).includes(c));
  const said = q.why.match(/\S.*?(?:[.!?](?=\s+[A-Z$\d])|$)/g) || [];
  const kept = said.filter((s) => !/\b(?:choices?|options?|incorrect|distractors?|other answers?|the others?)\b/i.test(s) && (plain(s).includes(plain(q.right)) || !others.some((c) => plain(s).includes(c))));
  return kept.length ? kept.join(' ') : said[0] || '';
}
// "Six, because every pair is joined" beside "Four, since there are four corners": the numbers are enough, and the reasons tell.
function bareChoices(q) {
  const all = [q.right, ...q.wrong].map((c) => /^(.{1,80}?),? (?:because|since) .{8,}$/.exec(line(c))?.[1]);
  if (q.wrong.length < 3 || all.some((c) => !c) || new Set(all.map(plain)).size < all.length) return q;
  return { ...q, right: all[0], wrong: all.slice(1) };
}
export const tidyQuiz = (given) => tidied(bareChoices(given));
const tidied = (q) => ({ ask: indexed(noChoices(line(q.ask))), right: tidyChoice(q.right), wrong: q.wrong.map((c) => tidyChoice(wordless(q.right) ? noWords(line(c)) : c)), why: indexed(ownWords(line(q.why))) });

// The reason shown after answering, written by someone who sees the question and its right answer but not the other choices. The one written with
// the question often says something false about the other choices.
// `working` is how a check got to that answer. Left to itself, the model makes up a way for a calculation to come to it.
export const askWhy = (q, pages = '', working = '') => ({
  kind: 'why',
  system: 'A student has just answered a quiz question. Explain in one or two short sentences why the given answer is right. The student can see the answer, so add what makes it so instead of saying it again. Give only the reason or the calculation that leads to the answer.' + (pages ? ' Take the reason from the pages, and tell it as a fact.' : '') + (working ? ' Somebody\'s working comes with it. Go by it where it leads to the right answer, and leave out what it says about other choices and their letters. Say in words where each number comes from.' : '') + ' Do not mention the other choices, the notes, or any example that is not in the question. Write maths as LaTeX between single dollar signs.',
  messages: say(`${pages && `PAGES\n${pages}\n\n`}Question: ${q.ask}\n\nRight answer: ${q.right}${working && `\n\nWORKING\n${working}`}`),
  most: 250,
});
// The right answer again is no reason for it.
export const repeats = (q, why) => plain(why) === plain(q.right) || (gist(why).size > 3 && gist(why).size <= gist(q.right).size && within(why, q.right) === 1);
export const quizText = (list_) => list_.map((q) => `? ${q.ask}\n+ ${q.right}\n${q.wrong.map((w) => `- ${w}`).join('\n')}\n= ${q.why}`).join('\n\n');

// ---------- Questions ----------

// Made-up questions for each subtopic. A real question is easier to match to these than to a name.
export const askExamples = ({ topic, name, goal }) => ({
  kind: 'examples',
  messages: say(`A university course has the topic "${topic}" with the subtopic "${name}"${goal ? ` (${goal})` : ''}\n\nWrite 3 short, varied exam questions (each one complete, under 45 words, a different situation each time) that test exactly this subtopic, and list key terms such questions contain.`),
  schema: shape({ questions: list(text(420), 3), terms: text(120) }),
  most: 420,
});

export const askStarts = (lines) => ({
  system: 'You find where each question starts in a problem sheet. Parts such as (a) and (b) belong to their question and are not questions of their own.',
  messages: say(`${lines.map((l) => `${l.i}| ${l.text.slice(0, 110)}`).join('\n')}\n\nList the main questions in order: the number each one has on the sheet, or its place if it has none, and the line it starts on. If there are no questions here, give an empty list.`),
  schema: { type: 'array', maxItems: 30, items: shape({ number: text(12), line: { type: 'integer', minimum: lines[0].i, maximum: lines.at(-1).i } }) },
  most: 500,
});

export const askTyped = ({ what, raw, seed, code = 0 }) => ({
  kind: 'typed',
  system: `You type out ${what} for a study app, word for word. ${MATHS} Keep every part and its label, such as (a). Don't solve, shorten or add anything.${code ? ' Program code was taken out: keep each [CODE 1] on a line of its own where it is.' : ''} Reply with only the ${what === 'questions' ? 'question' : 'solution'}.`,
  messages: say(raw),
  most: 1800,
  seed,
});

// Words with no maths in them need no typing out.
export const isPlain = (words) => /^[\p{L}\d\s.,;:!?'"’‘“”()/%£&–—-]*$/u.test(words) && !/(?<![\p{L}'’])(?![aAI]\b)\p{L}(?![\p{L}'’])/u.test(words.replace(/^\s*\(?[A-Za-z][.)]/gm, '').replace(/^(\s*(?:[A-Z]{0,2}\d+|\([a-z]\))[.):]*\s+\(?)[A-E]\b/gm, '$1').replace(/^\s*Q(?=\d)|(?<![\p{L}\d])\([a-h]\)/gmu, '')) && !/\d\s*[-–—/]\s*\d|\d\s?\(/.test(words);
// The words in what was typed out that weren't in the file. With little to type, a small model can go on to make things up.
const squashed = (words) => words.normalize('NFKC').toLowerCase().replace(/[^\p{L}]/gu, '');
export function invents(typedOut, raw) {
  const had = squashed(raw);
  const said = (typedOut.replace(/\\(?:text|textbf|mathrm|operatorname)\b/g, ' ').replace(/\\[a-z]+/gi, ' ').match(/\p{L}{4,}/gu) || []).map(squashed);
  return said.filter((word) => !had.includes(word)).length > 3 + said.length * 0.15;
}

// A raised sign with nothing under it, "is $^{+}$even", that the page doesn't have.
const strays = (typedOut, raw) => typedOut.replace(/\$\^\{?([-+*])\}?\$(?=[A-Za-z])/g, (all, sign) => (raw.includes(`^{${sign}}`) ? all : ''));
// Two letters side by side, such as the edge sa, that were typed out as s with a small a, though the page has them level.
export const level = (typedOut, raw) => strays(typedOut, raw).replace(/(?<![\\\w])([A-Za-z])_(?:\{([A-Za-z]{1,2})\}|([A-Za-z]))(?![\w}])/g, (all, a, b, c) => (new RegExp(`(?<![A-Za-z])${a}${b ?? c}(?![A-Za-z])`).test(raw) && !raw.includes(`${a}_{${b ?? c}}`) ? `${a}${b ?? c}` : all));

export const askPick = (subs, question) => ({
  kind: 'pick',
  system: `You file exam questions under the one subtopic whose method solves them. Judge by the technique needed, not by the story or by which distribution is mentioned.\n\nSUBTOPICS\n${listed(subs)}`,
  messages: say(`QUESTION\n${question.slice(0, 2400)}\n\nGive the best and second best subtopic numbers.`),
  schema: shape({ best: { type: 'integer', minimum: 0, maximum: subs.length - 1 }, second: { type: 'integer', minimum: 0, maximum: subs.length - 1 } }),
  most: 30,
});
function listed(subs) {
  const rows = (goals) => subs.map((s, k) => `${s.topic !== subs[k - 1]?.topic ? `[${s.topic}]\n` : ''}${k}. ${s.name}${goals && s.goal ? `: ${s.goal}` : ''}`).join('\n');
  // A very long module only fits without the goals.
  return rows(true).length < 16000 ? rows(true) : rows(false).slice(0, 18000);
}

export const askAgain = (subs, question) => ({
  kind: 'again',
  messages: say(`QUESTION\n${question.slice(0, 1200)}\n\nWhich subtopic teaches the method that solves this question? Judge by the step a student must do, not by the story.\n\n${subs.map((s, i) => `${'ABCDEFGH'[i]}. ${s.name} (topic: ${s.topic}). ${s.goal}\n${s.examples.filter((x) => x.length > 25).slice(0, 2).map((x) => `   e.g. ${x.slice(0, 260)}\n`).join('')}`).join('')}\nReply with one letter.`),
  most: 1,
  letters: true,
});

// ---------- Answers ----------

// "In the same network", "the graph in Question 3": a question that can't be answered without an earlier one.
const BACK = /\b(?:previous|preceding|last|earlier)\s+(?:question|exercise|problem|part)s?\b|\b(?:as|from|of|in)\s+(?:before|above)\b|^\W*(?:now\s+)?(?:repeat|redo)\b/i;
const OTHER = /\b(?:question|exercise|problem|q)s?\.?\s*(\d+(?:\.\d+)*)/gi;
const SAME = /\b(?:in|for|with|from|using|use|of|on|to|under|as|consider|take)\s+(?:the|this|that|these|those)\s+same\s+([\w$\\-]+)(?![\w$\\-]|\s+as\b)/i;
// "The same kettle" near the start, when no kettle has been in the question yet. Further on it is the question's own.
function sameAsBefore(words) {
  const m = SAME.exec(words.slice(0, 260));
  return !!m && !words.slice(0, m.index).toLowerCase().includes(m[1].toLowerCase().replace(/s$/, ''));
}
// A question without its own number, title and marks: "Question 4: Problem 1 (20 points)".
const LABEL = /^\W*(?:(?:question|exercise|problem|q)\.?\s*(?:\d+(?:\.\d+)*[a-z]?)?|\d+(?:\.\d+)*[a-z]?(?=[.):\s])|[([]\s*\d+\s*(?:points?|marks?|pts?|%)?\s*[)\]])(?=\W|$)\W*/i;
function bareQuestion(words) { let out = words; for (let k = 0; k < 5 && LABEL.test(out); k += 1) out = out.replace(LABEL, ''); return out; }
// What to read before each of a sheet's questions, or ''. `list` is [{ number, text }] in order.
export function leansOn(list) {
  const out = [];
  for (const [k, { number, text: words }] of list.entries()) {
    const own = bareQuestion(words);
    const named = [...own.matchAll(OTHER)].map((m) => list.findIndex((x) => String(x.number) === m[1])).filter((i) => i >= 0 && i < k && list[i].number !== number);
    const from = [...new Set(named.length ? named : k && (BACK.test(own) || sameAsBefore(own)) ? [k - 1] : [])];
    out.push(from.map((i) => [out[i], list[i].text].filter(Boolean).join('\n\n')).join('\n\n').slice(0, 2400));
  }
  return out;
}
// The same with what those questions came to, so that it isn't all worked out again. `earlier` is [{ text, final }].
export const withAnswers = (before, earlier) => earlier.reduce((words, { text: asked, final }) => (asked && final && words.includes(asked) ? words.replace(asked, () => `${asked}\n\nITS ANSWER, WHICH IS RIGHT: ${final.slice(0, 400)}`) : words), before);
// Everything a question may need that isn't in it.
export const around = (intro, before) => [intro && `THE TOP OF THE SHEET, IN CASE THE QUESTION NEEDS IT\n${intro.slice(0, 1200)}`, before && `THE EARLIER QUESTION IT REFERS TO. DO NOT ANSWER THIS ONE\n${before}`].filter(Boolean).join('\n\n');

const labels = (parts) => parts.map((p) => `(${p})`).join(', ').replace(/, (?=[^,]*$)/, ' and ');
export const askAnswer = ({ question, intro, before, name, pages, notes, think, parts = [], all = true, seed }) => ({
  kind: think ? 'think' : 'answer',
  system: (pages ? 'You write model answers for a university student. Answer in one to three short paragraphs that make the point and give the evidence for it. ' : 'You write worked answers for a university student. Show each step briefly. ') + 'When it asks you to show, prove or explain something, give one short, complete argument and stop.' + (pages ? ' Go by the facts given first wherever they cover it, and name the people and sources they name. Write as somebody who knows this, and never mention the facts, a text or a course.' : '') + ' Maths is LaTeX between single dollar signs. If the question has parts, answer each under its own label. The last line must be "ANSWER:" followed by the final answer on that same line' + (pages && !parts.length ? ', in one sentence of at most 25 words.' : '.') + (/```|\b(?:code|program|programme|python|java(?:script)?|haskell|sql)\b/i.test(question) ? ' Program code goes between lines of ```, with its indents.' : ''),
  messages: say(`${pages ? `FACTS TO GO BY\n${pages}\n\n` : notes ? `FROM THE LECTURE NOTES, WHICH MAY HELP\n${notes}\n\n` : ''}${intro || before ? `${around(intro, before)}\n\n` : ''}${name ? `SUBTOPIC: ${name}\n\n` : ''}QUESTION\n${question.slice(0, 5000)}${!parts.length ? '' : all ? `\n\nAnswer all ${parts.length} parts, ${labels(parts)}, each under its own label. Write the ANSWER line once, at the very end, with the final answer to every part on it.` : `\n\nAnswer only ${parts.length > 1 ? 'parts' : 'part'} ${labels(parts)}. The rest is done already.`}${before ? '\n\nAnswer only this question, not the earlier one.' : ''}`),
  // For a think, as much as there is room for with the question. A later try gets more than the first, which may have run out.
  most: think ? 5800 : parts.length > 2 || seed ? 2600 : 1700,
  seed,
  ...(think && { think }),
});

// Asks for an argument, or for an example, rather than a value.
export const PROOF = /\b(?:prove|show\s+(?:that|why)|explain\s+why|justify|give\s+(?:a\s+|your\s+)?(?:reasons?|proof))\b/i;
export const EXAMPLE = /\b(?:give|find|construct)\s+(?:an?\s+)?(?:example|counter-?example)\b/i;

// Thinking out loud, which a worked answer shouldn't have in it.
export const muses = (answer) => /\bwait\b[,.!]|\bhmm+\b|\b(?:let me|let's|let us)\s+(?:re-?\w+|check|test|try|double)\b|\bre-?(?:evaluate|examine|calculate|read)\b|\bactually,|\bon second thought|\bmore directly,|\b(?:simpler|easier|better|cleaner) (?:argument|way|approach)(?: is\b|:)|\bdoes not (?:\w+ )?(?:create|give|yield|lead to|produce) a contradiction|\b(?:must|need to) refine\b|\?\s*(?:No|Yes)\b/i.test(answer);
export const askTidy = ({ question, answer, pages }) => ({
  kind: 'answer',
  system: `You tidy worked answers for a university student. Write the same answer again as ${pages ? 'one to three short paragraphs that make the point and give the evidence for it' : 'short, clean steps that lead straight to the result'}.` + ' Leave out wrong turns, doubts, questions to yourself, any mention of a text, pages or a course, and anything that is not needed. Keep every result and the final answer exactly as they are. Maths is LaTeX between single dollar signs. The last line must be "ANSWER:" followed by the final answer on that same line.',
  messages: say(`QUESTION\n${question.slice(0, 3000)}\n\nWORKED ANSWER\n${answer.slice(0, 7000)}`),
  most: 1500,
});

// Whether two final answers say the same. Asked as marking, because asked whether two answers are the same this model says no to
// nearly everything: 6 of 21 pairs that were, against 18 of 21 this way, with all 20 different ones told apart both ways.
export const askSame = (question, one, two) => ({
  kind: 'same',
  messages: say(`QUESTION\n${question.slice(0, 1500)}\n\nRIGHT ANSWER\n${one.slice(0, 600)}\n\nA STUDENT'S ANSWER\n${two.slice(0, 600)}\n\nIs the student's answer right? It may be written in another way, such as a fraction for a decimal, or with more or fewer words. It is wrong when a value, a choice or a part differs. Reply with only Yes or No.`),
  most: 1,
  letters: true,
});

const FINAL = /^[ *_#]*ANSWER[ *_]*:[ *_]*/gm;
export const finalOf = (answer) => { const at = [...answer.matchAll(FINAL)].at(-1); return at ? answer.slice(at.index + at[0].length).trim() : ''; };
// As the student sees it: the last line without the word that marked it.
const SHOWN = '**Answer:** ';
// "Here is the worked solution.", and a heading that only names the question.
const GREETING = /^(?:here (?:is|are)|below (?:is|are)|sure|certainly|of course)\b[^\n]*\n+/i;
const TITLE = /^[#*\s]*(?:(?:worked )?(?:solution|answer)s?(?: to| for)?\s*)?(?:problem|question|exercise)\s*[\d.]+\s*:?\s*(?:solution|answer)?[*:\s]*\n+/i;
// "(a) x = \frac{1}{2}, (b) 3" gets its dollars part by part.
const eachPart = (final) => final.split(/((?:^|[;,.]?\s+)\([a-z]\)\s*)/).map((t, k) => (k % 2 || !bare(t) ? t : dollars(t))).join('');
// It was given a part of the notes, which the student doesn't see beside it.
const NOTED = /(\b[Tt]he (?:theorem|lemma|definition|fact|result|formula)) (?:provided|given)(?: in the (?:lecture )?notes)?(?=[,.])/g;
// `question` is given to leave out a first line that only says the question again.
export const shown = (answer, question = '') => {
  // A last line that is only maths often comes without its dollars.
  const text = answer.replace(FINAL, () => SHOWN).replace(/([^\n])\n(?=\*\*Answer:\*\* )/g, '$1\n\n').replace(NOTED, '$1').replace(/^(\*\*Answer:\*\* )(.+)$/m, (all, mark, final) => (bare(final) ? mark + eachPart(final) : all));
  const bones = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, '');
  const greeted = text.trimStart().replace(GREETING, '').replace(TITLE, '').replace(/^(?!1[.)])\d+[.)]\s+/, '');
  const [first] = greeted.split('\n');
  return bones(first).length > 12 && bones(question).includes(bones(first)) ? greeted.slice(first.length).trimStart() : greeted;
};
export const beforeFinal = (answer) => (answer.includes(SHOWN) ? answer.slice(0, answer.lastIndexOf(SHOWN)).trim() : answer);
export const finalShown = (answer) => (answer.includes(SHOWN) ? answer.slice(answer.lastIndexOf(SHOWN) + SHOWN.length).trim() : '');

// ---------- Making text safe to keep ----------

// JSON turns \times and \frac into a tab and a form feed when the model forgets to double the backslash.
export const mended = (x) => (typeof x === 'string'
  ? x.replace(/\t(?=[a-z])/g, '\\t').replace(/\f(?=[a-z])/g, '\\f').replace(/\x08(?=[a-z])/g, '\\b').replace(/\r(?=[a-z])/g, '\\r').replace(/\n(?=(?:abla|eq|ot|u|leq|geq|mid|eg)\b)/g, '\\n')
  : Array.isArray(x) ? x.map(mended)
    : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, mended(v)])) : x);

// The two other ways models write maths, as dollars, and nothing that the reply's own keywords could be confused with.
export function safe(words) {
  let out = words.replace(/^```\w*\n([\s\S]*?)\n```\s*$/, '$1').replace(/\\\[([\s\S]*?)\\\]/g, (_, m) => `$$${m.trim()}$$`).replace(/\\\(([\s\S]*?)\\\)/g, (_, m) => `$${m.trim()}$`).trim();
  out = out.split('\n').map((l) => (/^\s*(\*\*)?END(\*\*)?\s*:?\s*$/.test(l) || readReply(`REPLY: x\n${l}\nEND`).length > 2 ? l.replace(/[A-Z]{3,}/, (w) => w[0] + w.slice(1).toLowerCase()) : l)).join('\n');
  return primed(dollared(out));
}
// KaTeX can't read v'_1^2, a dash and then a power with an index between them, and can read {v'_1}^2.
const primed = (words) => words.replace(/\$\$[^$]+\$\$|\$[^$\n]+\$/g, (m) => m.replace(/([A-Za-z]'+_(?:\w|\{[^{}]*\}))(?=\^)/g, '{$1}'));
// Words the free model has already read from a scan, maths and all, put back together from the lines they were on.
export const asRead = (lines) => lines.filter((l) => l !== '·').reduce((text, l) => (!text ? l : `${text}${/^(?:\(?(?:[a-z]|[ivx]{2,4})[.)]|\(?\d{1,2}[.)]|[-*•])\s/i.test(l) ? '\n\n' : ' '}${l}`), '');
// Text that can't go wrong, for when the maths can't be made to work.
export const flat = (words) => words.replace(/\\?\$/g, '').replace(/([\\`*_[\]<>~|])/g, '\\$1');
