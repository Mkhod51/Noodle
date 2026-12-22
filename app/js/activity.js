// What you finished on which day: { '2026-12-26': ['sub:cs275/t01-01', 'q:cs275/B1.2'] }.
// Unticking something takes it off the day it was ticked, so the grid only shows real work.
import { isoDay } from './dates.js';

export function createActivity(saved, save, now = () => new Date()) {
  const days = saved && !Array.isArray(saved) ? saved : {};
  return {
    record(key, on) {
      for (const day of Object.keys(days)) {
        days[day] = days[day].filter((k) => k !== key);
        if (!days[day].length) delete days[day];
      }
      if (on) (days[isoDay(now())] ||= []).push(key);
      save('activity', days);
    },
    day(iso) {
      const keys = days[iso] || [];
      const subs = keys.filter((k) => k.startsWith('sub:')).length;
      return { subs, questions: keys.length - subs, total: keys.length };
    },
    // Whole weeks from Monday, oldest first, ending with this one. Days still to come are null.
    weeks(n) {
      const today = now();
      const monday = today.getDate() - ((today.getDay() + 6) % 7);
      return Array.from({ length: n }, (_, w) => Array.from({ length: 7 }, (_d, d) => {
        const date = new Date(today.getFullYear(), today.getMonth(), monday - 7 * (n - 1 - w) + d);
        return date > today ? null : isoDay(date);
      }));
    },
  };
}

// 0 for nothing, then four steps that get stronger.
export const strength = (total) => (total === 0 ? 0 : total < 3 ? 1 : total < 6 ? 2 : total < 10 ? 3 : 4);

const some = (n, word) => (n ? `${n} ${word}${n === 1 ? '' : 's'}` : '');

export const activityText = ({ subs, questions }) => [some(subs, 'subtopic'), some(questions, 'question')].filter(Boolean).join(' and ') || 'Nothing';
