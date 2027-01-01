// A module's lecture recordings live with the course files, in <module code>/lectures.json
import { courseText } from './course.js';

export const lecturesFile = (mod) => `${mod.code}/lectures.json`;

const parse = (text) => (text ? JSON.parse(text).lectures || [] : []);

export const loadLectures = (mod) => courseText(lecturesFile(mod), parse);

// One group for each week, weeks in order and lectures as the file has them.
export function byWeek(lectures) {
  const weeks = new Map();
  for (const l of lectures) {
    if (!weeks.has(l.week)) weeks.set(l.week, []);
    weeks.get(l.week).push(l);
  }
  return [...weeks].sort(([a], [b]) => a - b).map(([week, list]) => ({ week, lectures: list }));
}

// The lecture `step` places along from this one, if there is one.
export function nextTo(lectures, id, step) {
  const at = lectures.findIndex((l) => l.id === id);
  return at < 0 ? null : lectures[at + step] || null;
}

// Which lesson on Echo360 a link leads to, or null.
export function lessonOf(url) {
  try { return decodeURIComponent(new URL(url).pathname.match(/^\/lesson\/([^/]+)/)[1]); } catch { return null; }
}

export const lectureName = (l) => (l.extra ? `Catch-up, week ${l.week}` : `Lecture ${l.number}`);

// 2026-10-05 as Mon 5 Oct.
export const shortDate = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).replace(',', '');
