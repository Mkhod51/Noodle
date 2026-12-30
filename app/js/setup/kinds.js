// What each of a module's files is for, worked out from its name. The student can change it.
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

const spaced = (name) => name.replace(/\.pdf$/i, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_\-.+]+/g, ' ').replace(/\s+/g, ' ').trim();

export const titleOf = (file) => {
  const name = file.split('/').at(-1).replace(/\.pdf$/i, '').replace(/_+/g, ' ').replace(/\s+/g, ' ').trim();
  return name ? name[0].toUpperCase() + name.slice(1) : file;
};

const RULES = [
  ['other', /\b(hand ?book|syllabus|timetable|reading list|module (guide|outline)|mark sheet|feedback|cover ?sheet)\b/i],
  ['solutions', /\b(solutions?|sols?|solns?|answers?|mark ?schemes?|model answers?)\b/i],
  ['textbook', /\b(text ?book|course ?book)\b/i],
  ['sheet', /\b(problems?|sheets?|exercises?|worksheets?|assignments?|course ?works?|tutorials?|seminars?|home ?works?|quiz(zes)?|labs?|ps ?\d+|hw ?\d+|cw ?\d+|tut ?\d+)\b/i],
  ['paper', /\b(exams?|examinations?|papers?|past|mocks?|specimen|finals?|mid ?terms?)\b/i],
  ['notes', /\b(lectures?|lecs?|notes?|slides?|chapters?|ch ?\d+|weeks?|wk ?\d+|topics?|l ?\d+|units?|handouts?)\b/i],
  // Only a year in the name, such as "Summer 2024".
  ['paper', /\b(summer|june|may|january|april)\b.*\b(19|20)\d\d\b|^(19|20)\d\d$/i],
];

// The file's own name counts first, then the folders it came in, nearest first. A very long file nobody named is a book.
export function guessKind(from, pages = 0) {
  const parts = from.split('/').map(spaced).reverse();
  for (const part of parts) for (const [kind, rule] of RULES) if (rule.test(part)) return kind;
  return pages > 250 ? 'textbook' : 'notes';
}

export const looksDue = (from) => /\b(assignments?|course ?works?|cw ?\d+)\b/i.test(spaced(from.split('/').at(-1)));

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
