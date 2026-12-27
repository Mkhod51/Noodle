// Chooses what of a lecture goes with a question. The model on the Mac has room for 8192 tokens in all:
// 1024 are kept for its reply, up to 1100 for the picture and about 700 for its instructions. That leaves
// about 5300, shared between the transcript and the conversation. A token is at least 2.5 characters of either,
// and nearer 4 in plain speech, so 13500 characters are always safe.
const MOST_WORDS = 9000;
export const MOST_CHAT = 4000;
// The conversation can't shrink the transcript to nothing, however much was typed.
const LEAST_WORDS = 3000;

const BEFORE = 180;
const AFTER = 20;
const MINUTE = 75;
// How long one passage lasts, and the most characters in it, so a time is given often enough to be useful.
const PASSAGE = 40;
const LONGEST_PASSAGE = 600;

const COMMON = new Set(`a about again all also am an and any are as at be because been but by can could did do does doing done explain for from get give go
going had has have he her here him his how i if in into is it its just know like lecture lecturer let ll me mean means more my no not now of
ok on one or our out over please re really right s said say saying says she should so some something t tell than that the their them then
there these they thing this those to too understand up us use used ve very was we were what when where which who why will with work works would yeah you your`.split(/\s+/));

// 23:10, or 1:02:03 after an hour.
export function clock(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0));
  const two = (n) => String(n).padStart(2, '0');
  const [hours, minutes] = [Math.floor(s / 3600), Math.floor(s / 60) % 60];
  return hours ? `${hours}:${two(minutes)}:${two(s % 60)}` : `${minutes}:${two(s % 60)}`;
}

// Words to look for, with endings taken off roughly so "bounds" finds "bound" and "sorting" finds "sorted".
export function keywords(text) {
  const words = text.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f’']/g, '').match(/[\p{L}\p{N}]+/gu) || [];
  return words.filter((w) => w.length > 1 && !COMMON.has(w)).map((w) => {
    const root = w.length > 4 ? w.replace(/(?:ations?|ings?|ed|es|ly|s)$/, '') : w.length > 3 ? w.replace(/s$/, '') : w;
    // sorting is sort, and running is run.
    return (root.length > 2 ? root : w).replace(/([bdgmnprt])\1$/, '$1').replace(/(.{3,})[ey]$/, '$1');
  });
}

function passages(cues) {
  const list = [];
  for (const cue of cues) {
    const last = list[list.length - 1];
    if (last && cue.end - last.start <= PASSAGE && last.text.length + cue.text.length < LONGEST_PASSAGE) {
      last.text += ` ${cue.text}`;
      last.end = cue.end;
    } else list.push({ start: cue.start, end: cue.end, text: cue.text });
  }
  return list;
}

const line = (p) => `[${clock(p.start)}] ${p.text}`;
const lines = (list) => list.map(line).join('\n');

// Takes from the list in the order given until there is no more room, and puts what it took back in order of time.
function fill(list, room) {
  const kept = [];
  for (const p of list) {
    const size = line(p).length + 1;
    if (size > room) continue;
    kept.push(p);
    room -= size;
  }
  return kept.sort((a, b) => a.start - b.start);
}

// The passages that share the most with the question. A word said all through the lecture says little about where to look.
function matching(list, query, room) {
  const terms = [...new Set(keywords(query))];
  const bags = list.map((p) => keywords(p.text));
  const worth = new Map(terms.map((t) => [t, Math.log(1 + list.length / (1 + bags.filter((b) => b.includes(t)).length))]));
  const scored = list.map((p, i) => {
    const score = terms.reduce((sum, t) => sum + worth.get(t) * Math.min(2, Math.sqrt(bags[i].filter((w) => w === t).length)), 0);
    return { p, score };
  }).filter((s) => s.score > 0).sort((a, b) => b.score - a.score);
  const best = scored[0]?.score || 0;
  return fill(scored.filter((s) => s.score >= best * 0.35).map((s) => s.p), room);
}

// Some of every part of the lecture, for questions about all of it.
function spread(list, room) {
  const size = list.reduce((sum, p) => sum + line(p).length + 1, 0);
  const every = Math.max(1, size / Math.max(room, 1));
  const picked = [];
  for (let at = 0; at < list.length; at += every) picked.push(list[Math.floor(at)]);
  return fill(picked, room);
}

const WHOLE = /\b(summar\w*|overview|recap|overall|so far|(?:whole|entire|this|the) lecture (?:about|cover\w*)|main (?:points?|ideas?)|key (?:points?|ideas?)|missed)\b/i;

// The transcript around `time`, and the parts from elsewhere that help. All three are text with times, and '' if there is nothing.
// `earlier` is the question before this one, for a follow-up like "why?" that says nothing by itself.
export function chooseWords(cues, { time, kind = 'ask', text = '', earlier = '' }) {
  if (!cues?.length) return { before: '', after: '', elsewhere: '' };
  const now = time || 0;
  let room = Math.max(LEAST_WORDS, MOST_WORDS - text.length);
  // The end is what matters most, so that is what stays if they talk very fast.
  const upTo = (from) => {
    const heard = passages(cues.filter((c) => c.end > from && c.start <= now)).reverse();
    const kept = [];
    for (const p of heard) {
      if (line(p).length + 1 > room) break;
      kept.unshift(p);
      room -= line(p).length + 1;
    }
    return kept;
  };
  if (kind === 'minute') return { before: lines(upTo(now - MINUTE)), after: '', elsewhere: '' };
  const before = upTo(now - BEFORE);
  const after = fill(passages(cues.filter((c) => c.start > now && c.start <= now + AFTER)), room);
  room -= lines(after).length;
  const start = before[0]?.start ?? now;
  const rest = [...passages(cues.filter((c) => c.start < start)), ...passages(cues.filter((c) => c.start > now + AFTER))];
  let elsewhere = [];
  if (kind === 'ask') {
    const query = keywords(text).length < 2 ? `${text} ${earlier}` : text;
    elsewhere = WHOLE.test(text) ? spread(rest, room) : matching(rest, query, Math.min(room, 5000));
  }
  return { before: lines(before), after: lines(after), elsewhere: lines(elsewhere) };
}

// Where the conversation should start so it fits, always at one of the student's messages. The latest always goes.
export function startOf(turns, most = MOST_CHAT) {
  let start = turns.length - 1;
  let room = most - (turns[start]?.text.length || 0);
  for (let i = start - 1; i >= 0; i--) {
    room -= turns[i].text.length + 30;
    if (room < 0) break;
    if (turns[i].role === 'user') start = i;
  }
  return start;
}
