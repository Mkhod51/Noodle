// What each of a module's files is for, worked out from its name and how it starts. The student can change it.
export const KINDS = [
  { id: 'notes', name: 'Lecture notes', folder: 'Lecture notes' },
  { id: 'sheet', name: 'Problem sheet', folder: 'Problem sheets' },
  { id: 'paper', name: 'Past paper', folder: 'Past papers' },
  { id: 'solutions', name: 'Solutions', folder: 'Solutions' },
  { id: 'textbook', name: 'Textbook', folder: 'Textbook' },
  { id: 'other', name: 'Something else', folder: 'Other files' },
];
// The order the groups are listed in on a module's page.
const ORDER = ['textbook', 'paper', 'sheet', 'solutions', 'notes', 'other'];

const spaced = (name) => name.replace(/\.pdf$/i, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([a-z]{3})(\d)/gi, '$1 $2').replace(/(\d)([a-z]{3})/gi, '$1 $2').replace(/[_\-.+]+/g, ' ').replace(/\s+/g, ' ').trim();

export const titleOf = (file) => {
  const name = file.split('/').at(-1).replace(/\.pdf$/i, '').replace(/_+/g, ' ').replace(/\s+/g, ' ').trim();
  return name ? name[0].toUpperCase() + name.slice(1) : file;
};

// A lecture's own title can hold any of the words below, such as "Lecture 5 Problem solving" or "Chapter 7 Exercise and health".
// Only when nothing but those words comes after its number is it something that goes with the lecture, such as "Chapter 3 exercises".
const CODE = /^[a-z]{2,4} ?(?!(?:19|20)\d\d\b)\d{3,5}[a-z]?\s+(?=\S)/i;
const WORK = /^(?:\W|\d|v ?\d+|and|with|on|for|final|extra|further|practice|revision|past|exams?|papers?|problems?|sets?|sheets?|work ?sheets?|exercises?|questions?|tutorials?|seminars?|home ?works?|quiz(?:zes)?|labs?|solutions?|sols?|answers?)+$/i;
function isLecture(name) {
  if (/\b(lectures?|slides)( notes)?$/i.test(name)) return true;
  const rest = /^(?:lectures?|lecs?|slides|chapters?|ch|topics?) ?\d+\b(.*)$/i.exec(name.replace(CODE, ''))?.[1];
  return !!rest && !WORK.test(rest);
}

const RULES = [
  ['other', /\b(formula(e|s)?( ?(sheet|book(let)?|list))?$|statistical tables|(assessment|assignment|course ?work) brief|marking criteria|rubric)/i],
  // "Solutions of linear equations" is a lecture.
  ['solutions', /\b(solutions?(?! of (?!.*(sheet|problem|exercise|exam|paper|\d)))|sols?|solns?|answers?|ans|mark ?schemes?|model answers?)\b|^ms\b.*\d|\bkey$/i],
  ['other', /\b(hand ?book|syllabus|timetable|reading list|module (guide|outline|info(rmation)?)|mark sheet|feedback|cover ?sheet)\b/i],
  ['textbook', /\b(text ?book|course ?book)\b/i],
  ['sheet', /\b(problems?|sheets?|exercises?|worksheets?|assignments?|course ?works?|tutorials?|seminars?|home ?works?|quiz(zes)?|labs?|ps ?\d+|es ?\d+|ex ?\d+|hw ?\d+|cw ?\d+|tut ?\d+)\b/i],
  ['paper', /\b(exams?|examinations?|papers?(?! [a-z]{3})|past (papers?|questions?)|class tests?|mocks?|specimen|mid ?terms?)\b/i],
  ['sheet', /\b(questions|(example|support) class(es)?|(?:assessed|assessment) \w+|(?:essays?|assessments?)(?: \d+| questions?| titles?| topics?)?$)\b/i],
  ['notes', /\b(lectures?|lecs?|notes?|slides?|chapters?|ch ?\d+|weeks?|wk ?\d+|topics?|l ?\d+|units?|handouts?)\b/i],
  // "Final" is more often the last version of something than an exam.
  ['paper', /\bfinals?\b/i],
  // Only a year in the name, such as "Summer 2024" or "2018-19".
  ['paper', /\b(summer|june|may|january|april)\b.*\b(19|20)\d\d\b|^([a-z]{2,4} ?\d{3,5}[a-z]? )?(19|20)\d\d( (20)?\d\d)?$/i],
];

// What a file says it is on its first page: { lines, wide }, where wide is a page shaped like a slide.
const HEADS = [
  ['solutions', /\b(solutions?|model answers?|mark ?scheme)\b/i],
  ['sheet', /\b(problem (sheet|set)|exercises?|work ?sheet|exercise sheet|tutorial|home ?work|course ?work|assignment|assessed (essay|work|problems|questions)|essay (questions|titles|topics)|(extra|more|further) (practice|problems|questions)|practice (questions|problems))\b/i],
  ['notes', /\b(lecture|notes|chapter|slides)\b/i],
  ['other', /\bmodule (information|guide|outline|handbook)\b|\bsyllabus\b|\btimetable\b/i],
];
export function kindWithin({ lines, wide }) {
  if (wide) return 'notes';
  const top = lines.slice(0, 25).join('\n');
  if (/\b(time allowed|answer (all|any|both|one|two|three|four|five) (of the )?(\w+ )?questions)\b/i.test(top)) return 'paper';
  for (const line of lines.slice(0, 5)) for (const [kind, rule] of HEADS) if (line.length < 90 && rule.test(line)) return kind;
  return lines.filter((l) => /^\s*(exercise|question|problem)\s+\d/i.test(l)).length >= 3 ? 'sheet' : null;
}

// The file's own name counts first, then how it starts, then the folders it came in, nearest first. A very long file
// nobody named is a book.
export function guessKind(from, pages = 0, start = null) {
  const named = (part) => (isLecture(part) ? 'notes' : RULES.find(([, rule]) => rule.test(part))?.[0]);
  const [own, ...folders] = from.split('/').map(spaced).reverse();
  return named(own) || (start && pages <= 250 && kindWithin(start)) || folders.map(named).find(Boolean) || (pages > 250 ? 'textbook' : 'notes');
}

export const looksDue = (from, start = null) => /\b(assignments?|course ?works?|cw ?\d+)\b/i.test(spaced(from.split('/').at(-1)))
  || /\b(assessed|worth \d+ ?%|hand (it )?in by|submit (it |your \w+ )?by|deadline)/i.test(start?.lines.slice(0, 12).join('\n') || '');

// A file that holds the questions too, such as "Sheet 3 with solutions": its name without that part. Otherwise null.
export function withSolutions(from) {
  const less = from.replace(/[\s_\-(]+(with|and|incl|including|\+|&)[\s_\-.]*(the[\s_\-]+)?(worked[\s_\-]+|model[\s_\-]+)?(solutions?|answers?|sols?)\b\)?/i, '');
  return less === from ? null : less;
}

// A file's name without the words for solutions, the module's code, and what a browser or a person adds to a later copy.
const core = (file) => spaced(file.split('/').at(-1)).replace(CODE, '').toLowerCase()
  .replace(/\b(solutions?|sols?|solns?|answers?|ans|mark ?schemes?|model|worked|key|with|and|the|for|to|of|final|copy|v ?\d+)\b|\(\d+\)$/g, ' ')
  .replace(/([a-z])(\d)/g, '$1 $2').replace(/\b0+(?=\d)/g, '').replace(/\s+/g, ' ').trim();
// "PS3" and "Problem set 3" are the same kind of thing, and "Tutorial 3" is another.
const FAMILIES = [/\b(problems?|sheets?|ps|es|ex|exercises?|questions?)\b/, /\b(tutorials?|tut|seminars?|class(es)?)\b/, /\b(home ?works?|hw|assignments?|course ?works?|cw)\b/, /\blabs?\b/, /\bquiz(zes)?\b/, /\b(exams?|examinations?|papers?|mocks?|specimen|mid ?terms?|tests?)\b/];
const familyOf = (name) => FAMILIES.findIndex((f) => f.test(name));

// Which sheet or paper a solutions file goes with: the one with the same name once "solutions" is taken out,
// or else the only one of its kind that shares its numbers.
export function sheetFor(solutions, sheets) {
  const name = core(solutions);
  const same = sheets.find((s) => core(s) === name);
  if (same) return same;
  const digits = (t) => [...new Set(t.match(/\d+/g) || [])].sort().join(',');
  const mine = digits(name);
  if (!mine) return null;
  const family = familyOf(name);
  const close = sheets.filter((s) => digits(core(s)) === mine);
  const alike = family < 0 ? close : close.filter((s) => familyOf(core(s)) === family);
  const list = alike.length ? alike : close.filter((s) => familyOf(core(s)) < 0);
  return list.length === 1 ? list[0] : null;
}

// The groups on the module's page. Files that were there before setup keep the group they were in.
export function groupFiles(files, setup) {
  const known = new Set(Object.keys(setup.files));
  const groups = files.map((g) => ({ ...g, files: g.files.filter((f) => !known.has(f.file)) }));
  for (const kind of ORDER) {
    const mine = [...known].filter((f) => setup.files[f].kind === kind).map((f) => ({ name: titleOf(f), file: f })).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
    if (!mine.length) continue;
    const { folder } = KINDS.find((k) => k.id === kind);
    const there = groups.find((g) => g.name === folder);
    if (there) there.files.push(...mine); else groups.push({ name: folder, files: mine });
  }
  return groups.filter((g) => g.files.length);
}
