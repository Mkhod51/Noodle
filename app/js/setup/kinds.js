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

const spaced = (name) => name.replace(/\.pdf$/i, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([a-z]{3})(\d)/gi, '$1 $2').replace(/[_\-.+]+/g, ' ').replace(/\s+/g, ' ').trim();

export const titleOf = (file) => {
  const name = file.split('/').at(-1).replace(/\.pdf$/i, '').replace(/_+/g, ' ').replace(/\s+/g, ' ').trim();
  return name ? name[0].toUpperCase() + name.slice(1) : file;
};

const RULES = [
  ['other', /\b(hand ?book|syllabus|timetable|reading list|module (guide|outline|info(rmation)?)|mark sheet|feedback|cover ?sheet)\b/i],
  ['solutions', /\b(solutions?|sols?|solns?|answers?|mark ?schemes?|model answers?)\b/i],
  ['textbook', /\b(text ?book|course ?book)\b/i],
  ['sheet', /\b(problems?|sheets?|exercises?|worksheets?|assignments?|course ?works?|tutorials?|seminars?|home ?works?|quiz(zes)?|labs?|ps ?\d+|hw ?\d+|cw ?\d+|tut ?\d+)\b/i],
  ['paper', /\b(exams?|examinations?|papers?|past|mocks?|specimen|mid ?terms?)\b/i],
  ['notes', /\b(lectures?|lecs?|notes?|slides?|chapters?|ch ?\d+|weeks?|wk ?\d+|topics?|l ?\d+|units?|handouts?)\b/i],
  // "Final" is more often the last version of something than an exam.
  ['paper', /\bfinals?\b/i],
  // Only a year in the name, such as "Summer 2024".
  ['paper', /\b(summer|june|may|january|april)\b.*\b(19|20)\d\d\b|^(19|20)\d\d$/i],
];

// What a file says it is on its first page: { lines, wide }, where wide is a page shaped like a slide.
const HEADS = [
  ['solutions', /\b(solutions?|model answers?|mark ?scheme)\b/i],
  ['sheet', /\b(problem (sheet|set)|exercises?|work ?sheet|exercise sheet|tutorial|home ?work|course ?work|assignment|(extra|more|further) (practice|problems|questions)|practice (questions|problems))\b/i],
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
  const named = (part) => RULES.find(([, rule]) => rule.test(part))?.[0];
  const [own, ...folders] = from.split('/').map(spaced).reverse();
  return named(own) || (start && pages <= 250 && kindWithin(start)) || folders.map(named).find(Boolean) || (pages > 250 ? 'textbook' : 'notes');
}

export const looksDue = (from, start = null) => /\b(assignments?|course ?works?|cw ?\d+)\b/i.test(spaced(from.split('/').at(-1)))
  || /\b(assessed|worth \d+ ?%|hand (it )?in by|submit (it |your \w+ )?by|deadline)/i.test(start?.lines.slice(0, 12).join('\n') || '');

const core = (file) => spaced(file.split('/').at(-1)).toLowerCase().replace(/\b(solutions?|sols?|solns?|answers?|mark ?schemes?|model|with|and|the|for|to)\b/g, ' ').replace(/\s+/g, ' ').trim();

// Which sheet or paper a solutions file goes with: the one with the same name once "solutions" is taken out,
// or else the only one that shares its numbers.
export function sheetFor(solutions, sheets) {
  const name = core(solutions);
  const same = sheets.find((s) => core(s) === name);
  if (same) return same;
  const digits = (t) => (t.match(/\d+/g) || []).map(Number).join(',');
  const mine = digits(name);
  const close = mine ? sheets.filter((s) => digits(core(s)) === mine) : [];
  return close.length === 1 ? close[0] : null;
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
