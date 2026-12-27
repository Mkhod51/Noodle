// Turns a markdown table of lecture recordings into the lectures of a module's lectures.json.
// Nothing is rewritten: titles, dates, topics, files and links are kept as they are.
import { validDate } from '../../app/js/dates.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const CATCH_UP = /\*\(Catch-up[^)]*\)\*/i;
const LESSON = /\]\((https:\/\/echo360\.org\.uk\/lesson\/[^)\s]+)\)/;

// The cells of a table row. A pipe written as \| belongs to its cell.
const cells = (line) => line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/).map((c) => c.replace(/\\\|/g, '|').trim());

// Columns are named differently from file to file, so they are found by what their heading says.
const HEADINGS = { number: /^#$/, week: /week/i, date: /date/i, title: /title/i, topics: /key topics/i, notes: /local/i, video: /video/i };
const columns = (head) => Object.fromEntries(Object.entries(HEADINGS).map(([name, heading]) => [name, head.findIndex((c) => heading.test(c))]));

// "Mon 5 Oct 2026, 15:00" is a date and a time. Without a time, there is none.
export function parseDate(text) {
  const [, d, month, y, time] = /(\d{1,2}) ([A-Z][a-z]{2})[a-z]* (\d{4})(?:,? (\d{1,2}:\d{2}))?/.exec(text) || [];
  const date = d && `${y}-${String(MONTHS.indexOf(month) + 1).padStart(2, '0')}-${d.padStart(2, '0')}`;
  if (!validDate(date)) throw new Error(`Cannot read the date "${text}"`);
  return { date, ...(time && { time: time.padStart(5, '0') }) };
}

function lecture(code, row, at) {
  const cell = (name) => row[at[name]] ?? '';
  const url = LESSON.exec(cell('video'))?.[1];
  // No recording, so nothing to watch.
  if (!url) return null;
  const number = Number(cell('number'));
  const week = Number(/\d+/.exec(cell('week'))?.[0]);
  if (!Number.isInteger(number) || number < 1) throw new Error(`No lecture number for "${cell('title')}"`);
  if (!week) throw new Error(`No week for lecture ${number}`);
  const extra = CATCH_UP.test(cell('title'));
  const topics = cell('topics');
  const notes = [...cell('notes').matchAll(/`([^`]+)`/g)].map((m) => m[1]).filter((f) => /\.pdf$/i.test(f)).map((f) => `${code}/${f}`);
  return {
    id: `L${number}`, number, week, ...parseDate(cell('date')), title: cell('title').replace(CATCH_UP, '').trim(),
    ...(extra && { extra }), ...(topics && { topics }), notes, url,
  };
}

export function parseLectures(code, markdown) {
  const lines = markdown.replace(/\r/g, '').split('\n');
  const found = [];
  let at = null;
  lines.forEach((line, i) => {
    if (!line.trim().startsWith('|')) { at = null; return; }
    // A table starts with its headings and a row of dashes. Only tables of recordings are read.
    if (/^[\s|:-]+$/.test(line)) return;
    if (/^\s*\|[\s|:-]+$/.test(lines[i + 1] || '')) {
      const here = columns(cells(line));
      at = here.title >= 0 && here.video >= 0 ? here : null;
    } else if (at) {
      const made = lecture(code, cells(line), at);
      if (made) found.push(made);
    }
  });
  return found;
}

// What replacing one list with another would do, a line for each lecture that differs.
export function changes(before, after) {
  const old = new Map(before.map((l) => [l.id, l]));
  const ids = new Set(after.map((l) => l.id));
  const out = [];
  for (const l of after) {
    const was = old.get(l.id);
    if (!was) out.push(`add ${l.id}: ${l.title}`);
    else {
      const keys = [...new Set([...Object.keys(was), ...Object.keys(l)])].filter((k) => JSON.stringify(was[k]) !== JSON.stringify(l[k]));
      if (keys.length) out.push(`change ${l.id}: ${keys.map((k) => `${k} ${JSON.stringify(was[k]) ?? 'none'} -> ${JSON.stringify(l[k]) ?? 'none'}`).join(', ')}`);
    }
  }
  for (const l of before) if (!ids.has(l.id)) out.push(`remove ${l.id}: ${l.title}`);
  return out;
}
