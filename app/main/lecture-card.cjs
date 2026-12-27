// Where the assistant's card sits over the video. Everything is measured inside the video's own area.
const CARD = { width: 400, height: 540 };
const LEAST = { width: 300, height: 260 };
const PILL = { width: 92, height: 42 };
// Clear of the player's controls along the bottom.
const START = { x: 18, y: 62, ...CARD, right: true, bottom: true };

const clamp = (n, low, high) => Math.min(Math.max(n, low), Math.max(low, high));
const isSize = (n) => Number.isFinite(n) && n > 0;

// What is saved is the gap to the nearest side, not to the left and top, so the card keeps to its corner when the
// window changes size. x is the gap to the right edge if right is true, and y to the bottom edge if bottom is.
function readCard(saved) {
  if (!saved || ![saved.x, saved.y].every(Number.isFinite) || !isSize(saved.width) || !isSize(saved.height)) return START;
  return {
    x: saved.x,
    y: saved.y,
    width: Math.max(saved.width, LEAST.width),
    height: Math.max(saved.height, LEAST.height),
    right: !!saved.right,
    bottom: !!saved.bottom,
  };
}

// Moves it to fit first, and only makes it smaller when there is no room at all.
function fit(card, area, size = card) {
  const along = (gap, length, room, far) => {
    const fitted = Math.min(length, room);
    const start = clamp(gap, 0, room - fitted);
    return [Math.round(far ? room - fitted - start : start), Math.round(fitted)];
  };
  const [x, width] = along(card.x, size.width, area.width, card.right);
  const [y, height] = along(card.y, size.height, area.height, card.bottom);
  return { x, y, width, height };
}

// The pill shares the card's gaps, which puts it on the corner of the card nearest the edge of the video.
const place = (card, area, open, zoom = 1) => fit(card, area, open ? card : { width: PILL.width * zoom, height: PILL.height * zoom });

// Where something dragged from start has got to. edge is n, s, e, w or a corner such as se.
function drag(start, { kind, edge, dx, dy }, area) {
  if (kind === 'move') {
    return { ...start, x: clamp(start.x + dx, 0, area.width - start.width), y: clamp(start.y + dy, 0, area.height - start.height) };
  }
  const along = (from, length, by, room, least, near, far) => {
    const small = Math.min(least, room);
    if (near) { const to = clamp(from + by, 0, from + length - small); return [to, from + length - to]; }
    if (far) return [from, clamp(length + by, small, room - from)];
    return [from, length];
  };
  const [x, width] = along(start.x, start.width, dx, area.width, LEAST.width, edge.includes('w'), edge.includes('e'));
  const [y, height] = along(start.y, start.height, dy, area.height, LEAST.height, edge.includes('n'), edge.includes('s'));
  return { x, y, width, height };
}

// What to save after a drag. A side that wasn't dragged keeps its saved length, because the one on screen
// may only be shorter to fit a small window. The pill never changes the card's size.
function remember(card, start, rect, area) {
  const rightGap = area.width - rect.x - rect.width;
  const bottomGap = area.height - rect.y - rect.height;
  const right = rightGap <= rect.x;
  const bottom = bottomGap <= rect.y;
  return {
    x: right ? rightGap : rect.x,
    y: bottom ? bottomGap : rect.y,
    width: rect.width === start.width ? card.width : rect.width,
    height: rect.height === start.height ? card.height : rect.height,
    right,
    bottom,
  };
}

// The page works in CSS pixels and the window in its own, which differ once the page is zoomed.
function toWindow(bounds, zoom) {
  const { x, y, width, height } = bounds || {};
  if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) return null;
  const [left, top] = [Math.round(x * zoom), Math.round(y * zoom)];
  return { x: left, y: top, width: Math.max(1, Math.round((x + width) * zoom) - left), height: Math.max(1, Math.round((y + height) * zoom) - top) };
}

// A drag message is only used if it is one of the two kinds and moves by a real amount.
function isDrag(message) {
  const { kind, edge, dx, dy } = message || {};
  return (kind === 'move' || (kind === 'resize' && /^([ns][ew]?|[ew])$/.test(edge))) && Number.isFinite(dx) && Number.isFinite(dy);
}

module.exports = { readCard, place, drag, remember, toWindow, isDrag, START, LEAST, PILL };
