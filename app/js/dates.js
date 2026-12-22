const DAY = 86400000;
const parts = (iso) => iso.split('-').map(Number);

export const validDate = (iso) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) return false;
  const [y, m, d] = parts(iso);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
};

// The day where you are, as 2027-05-15.
export const isoDay = (date) => [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, '0')).join('-');

// Whole calendar days from today to the date, whatever the time or the clock change.
export function daysUntil(iso, now = new Date()) {
  const [y, m, d] = parts(iso);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / DAY);
}

export function countdown(iso, now) {
  const n = daysUntil(iso, now);
  if (n === 0) return 'Today';
  if (n < 0) return 'Exam done';
  return n === 1 ? '1 day' : `${n} days`;
}

export function longDate(iso) {
  const [y, m, d] = parts(iso);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}
