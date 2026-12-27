const { ECHO, UUID } = require('./lecture-links.cjs');

// Echo360 publishes none of this, so everything here expects to be wrong and gives back nothing rather than fail.
const MOST_CUES = 20000;

const transcriptUrls = (lesson, media) => {
  const base = `https://${ECHO}/api/ui/echoplayer/lessons/${encodeURIComponent(lesson)}/medias/${encodeURIComponent(media)}`;
  return { json: `${base}/transcript`, vtt: `${base}/transcript-file?format=vtt` };
};

// The ids of a lesson's recordings, likeliest first. data is the page's player data, as an object or as the
// script it came in, where the quotes may be escaped once or twice.
function findMediaIds(data) {
  let text = '';
  try { text = typeof data === 'string' ? data : JSON.stringify(data) || ''; } catch { return []; }
  text = text.replace(/&quot;|\\+u0022/g, '"').replace(/\\+(["/])/g, '$1');
  const find = (pattern) => [...text.matchAll(new RegExp(pattern, 'gi'))].map((m) => m[1].toLowerCase());
  return [...new Set([
    ...find(`"mediaId"\\s*:\\s*"(${UUID})"`),
    ...find(`/medias/(${UUID})`),
    ...find(`"(?:medias?|playableMedias|video)"\\s*:\\s*\\[?\\s*\\{[^{}]{0,500}?"id"\\s*:\\s*"(${UUID})"`),
  ])];
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ', lrm: '', rlm: '' };
const plain = (text) => String(text).replace(/<\/?[a-z][^<>]*>/gi, '').replace(/&(#39|\w+);/g, (all, name) => ENTITIES[name] ?? all).replace(/\s+/g, ' ').trim();

// Keeps the cues that make sense, in order. Null if none do.
function tidy(cues) {
  const good = cues.filter((c) => c.text && Number.isFinite(c.start) && c.start >= 0 && Number.isFinite(c.end) && c.end >= c.start);
  return good.length ? good.sort((a, b) => a.start - b.start).slice(0, MOST_CUES) : null;
}

const seconds = (ms) => (typeof ms === 'number' || (typeof ms === 'string' && ms.trim()) ? Number(ms) / 1000 : NaN);

function parseTranscript(json) {
  try {
    const data = typeof json === 'string' ? JSON.parse(json) : json;
    let content = data?.data?.contentJSON;
    if (typeof content === 'string') content = JSON.parse(content);
    if (!Array.isArray(content?.cues)) return null;
    return tidy(content.cues.map((c) => ({ start: seconds(c?.startMs), end: seconds(c?.endMs), text: typeof c?.content === 'string' ? plain(c.content) : '' })));
  } catch {
    return null;
  }
}

function parseVtt(text) {
  if (typeof text !== 'string' || !/^\uFEFF?WEBVTT/.test(text)) return null;
  const time = (t) => t.split(':').reduce((sum, part) => sum * 60 + Number(part), 0);
  const cues = [];
  for (const block of text.replace(/\r\n?/g, '\n').split(/\n{2,}/)) {
    const lines = block.split('\n');
    const at = lines.findIndex((l) => l.includes('-->'));
    const times = lines[at]?.match(/^\s*((?:\d+:)?\d+:\d+(?:\.\d+)?)\s*-->\s*((?:\d+:)?\d+:\d+(?:\.\d+)?)/);
    if (times) cues.push({ start: time(times[1]), end: time(times[2]), text: plain(lines.slice(at + 1).join(' ')) });
  }
  return tidy(cues);
}

module.exports = { transcriptUrls, findMediaIds, parseTranscript, parseVtt };
