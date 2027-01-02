// Smooths a live reply so bursty chunks flow steadily, and splits it into blocks so finished parts stay put in the DOM.

// Keeps a slice from splitting a LaTeX formula ($...$ / $$...$$), an escape (\x), or a UTF-16 surrogate pair.
function safeEnd(text, pos) {
  let open = -1;
  let mark = '';
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\\') {
      if (i + 1 === pos) return Math.min(text.length, pos + 1);
      i += 1;
      continue;
    }
    if (text[i] === '$') {
      const now = text[i + 1] === '$' ? '$$' : '$';
      if (open < 0) {
        if (i >= pos) break;
        open = i;
        mark = now;
        if (now === '$$') i += 1;
      } else if (now === mark || mark === '$') {
        const end = i + (now === '$$' && mark === '$$' ? 2 : 1);
        if (end > pos) return end;
        open = -1;
        if (now === '$$' && mark === '$$') i += 1;
      }
    } else if (open < 0 && i >= pos) {
      break;
    }
  }
  const code = text.charCodeAt(pos - 1);
  if (code >= 0xd800 && code <= 0xdbff && pos < text.length) return pos + 1;
  return pos;
}

// Advances a fractional character cursor toward `target.length` at an adaptive pace.
// Larger queued bursts drain faster so output stays responsive without popping in all at once.
export function advance(cursor, target, dt) {
  const len = target.length;
  if (cursor >= len) return len;
  const step = Math.min(Math.max(dt, 0), 100) / 1000;
  if (!step) return cursor;
  const behind = len - cursor;
  const rate = 55 + behind * 5;
  let next = Math.min(len, cursor + rate * step);
  const pos = Math.floor(next);
  if (pos > Math.floor(cursor) && pos < len) {
    const safe = safeEnd(target, pos);
    if (safe > next) next = safe;
  }
  return next;
}

// Bold that hasn't ended yet would show its stars, so they wait for the rest of it.
export function hideStars(text) {
  const from = Math.max(text.lastIndexOf('\n\n'), 0);
  const end = text.slice(from).replace(/(^|[^*])\*$/, '$1');
  const stars = end.split('**');
  return text.slice(0, from) + (stars.length % 2 ? end : stars.slice(0, -1).join('**') + stars.at(-1));
}

const ITEM = /^\s*([-*+]|\d{1,9}[.)])\s/;

// Splits markdown into top-level blocks on blank lines, keeping fenced code, multi-line $$ maths and whole lists intact.
export function splitBlocks(text) {
  if (!text.trim()) return [];
  const lines = text.replace(/\r/g, '').split('\n');
  const blocks = [];
  let current = [];
  let fence = '';
  let math = false;

  const flush = () => {
    const joined = current.join('\n').trim();
    if (joined) blocks.push(joined);
    current = [];
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (fence) {
      current.push(line);
      if (trimmed.startsWith(fence) && trimmed.slice(fence.length).trim() === '') fence = '';
      continue;
    }
    if (math) {
      current.push(line);
      if (trimmed.endsWith('$$')) math = false;
      continue;
    }
    if (!trimmed) {
      // A list goes on past a blank line if what follows is indented or is another item.
      if (current.length && ITEM.test(current[0])) current.push('');
      else flush();
      continue;
    }
    if (current.at(-1) === '' && !/^(\s{2,}|\t)/.test(line) && !ITEM.test(line)) flush();
    const openFence = /^(`{3,}|~{3,})/.exec(trimmed);
    if (openFence) {
      fence = openFence[1][0].repeat(openFence[1].length);
      current.push(line);
      continue;
    }
    if (trimmed.startsWith('$$') && (trimmed.length === 2 || !trimmed.slice(2).includes('$$'))) {
      math = true;
    }
    current.push(line);
  }
  flush();
  return blocks;
}

// Frame-rate-independent scroll step to ease `gap` pixels toward the bottom without overshooting.
export function scrollStep(gap, dt) {
  if (gap <= 0) return 0;
  if (gap <= 1) return gap;
  const step = Math.min(Math.max(dt, 0), 100);
  if (!step) return 0;
  return Math.min(gap, Math.max(1, gap * (1 - Math.exp(-step / 70))));
}
