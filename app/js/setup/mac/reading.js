// Reads lectures and problem sheets with plain code, no AI: where each subtopic starts, and where each question
// starts and ends. A page is { n, width, height, lines: [{ text, rect, size?, bold?, side? }] }, as in pdf.js.
import { withListings } from '../code.js';
import { alike } from './matching.js';

const bare = (text) => text.toLowerCase().replace(/[^a-z0-9]/g, '');
const letters = (text) => /[A-Za-z]{3}/.test(text);
const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor((list.length - 1) / 2)];
const most = (list) => { const n = new Map(); for (const x of list) n.set(x, (n.get(x) || 0) + 1); return [...n].sort((a, b) => b[1] - a[1])[0]?.[0]; };
const sizeOf = (l) => l.size ?? (l.rect[3] - l.rect[1]) / 1.3;

// An open book is wide too, but it is two pages.
export const isSlides = (pages) => !!pages.length && middle(pages.map((p) => p.width / p.height / (p.lines.some((l) => l.side) ? 2 : 1))) > 1;

// The same pages without what is on nearly all of them, such as a header, and without bare page numbers.
// Each line keeps its place in the whole file as `i`, counting from 1.
export function withoutFurniture(pages) {
  const key = (l) => `${bare(l.text.replace(/\d+/g, ''))}|${Math.round(l.rect[1] / 6)}`;
  const seen = new Map();
  for (const p of pages) for (const k of new Set(p.lines.map(key))) seen.set(k, (seen.get(k) || 0) + 1);
  const often = Math.max(3, pages.length * 0.35);
  // With only two pages, what is at the very top or bottom of both.
  const both = (l, p) => pages.length === 2 && seen.get(key(l)) === 2 && (l.rect[3] < p.height * 0.1 || l.rect[1] > p.height * 0.9) && /[a-z]/i.test(l.text) && !/^\W*\d/.test(l.text);
  const slides = isSlides(pages);
  // A short file has too few pages to count, but its header is often its title again.
  const title = pages[0]?.lines.slice(0, 6).map((l) => bare(l.text)) || [];
  const again = (l, p) => p !== pages[0] && l.rect[1] < p.height * 0.1 && bare(l.text).length > 8 && title.some((t) => t.includes(bare(l.text)));
  let i = 0;
  return pages.map((p) => ({
    ...p,
    lines: p.lines.map((l) => { i += 1; return { ...l, i: l.i ?? i }; }).filter((l) => {
      // One question to a page looks like a header too.
      if (/^\W{0,3}(question|exercise|problem|q)\W{0,2}\d/i.test(l.text)) return true;
      // "3. 12" is an answer and not a page number.
      if (/^\d+\.\s+-?\d+(?:\.\d+)?$/.test(l.text)) return true;
      if (again(l, p) && p.width < p.height) return false;
      if (both(l, p)) return false;
      const edge = l.rect[1] < p.height * 0.12 || l.rect[3] > p.height * 0.88;
      // A list of the lecture's parts down the side of every slide.
      if (slides && pages.length > 8 && seen.get(key(l)) >= pages.length * 0.7) return false;
      if (edge && !slides && /^\W*(?:(?:please )?turn over|p\.?\s?t\.?\s?o\.?|(?:question \d+ )?continue[sd] (?:overleaf|on (?:the )?next page))\W*$/i.test(l.text)) return false;
      return !(edge && seen.get(key(l)) >= often) && !(edge && /^(page\s*)?[\d\s/|.\-–]*(of\s*\d+)?$/i.test(l.text));
    }),
  }));
}

// ---------- Lectures ----------

const DULL = /^(table of )?contents$|^references$|^bibliography$|^index$|^further reading$|^acknowledge?ments?$/i;
// Questions at the end of a lecture, and their answers.
const PRACTICE = /^(?:\d+(?:\.\d+)*\.?\s+)?(?:(?:solutions|answers)(?: to .*)?|(?:further |extra |practice |challenge )?(?:exercises|problems|questions))\W*$/i;
// Most lines on a page of contents end in a page number. Without the dots that lead to them, they have to go up, near the
// start of the file, because code and tables of numbers end in numbers too.
function isContents(p, pages) {
  if (p.lines.length < 6) return false;
  const ends = p.lines.flatMap((l) => { const m = /((?:\.\s*){3,})?\s*(?<!\S)(\d{1,3})$|((?:\.\s*){3,})(\d{1,3})$/.exec(l.text); return m && (m[1] || m[3] || (letters(l.text) && !/[=<>]/.test(l.text))) ? [{ dots: !!(m[1] || m[3]), n: Number(m[2] || m[4]) }] : []; });
  if (ends.length <= p.lines.length * 0.6) return false;
  if (ends.filter((e) => e.dots).length > ends.length * 0.4) return true;
  const up = ends.slice(1).filter((e, k) => e.n >= ends[k].n).length;
  return p.n - pages[0].n < Math.max(4, pages.length * 0.1) && up >= (ends.length - 1) * 0.9 && ends.at(-1).n > ends[0].n;
}

function titleOf(p) {
  if (!p.lines.length) return { text: '', size: 0, at: 0 };
  const high = p.lines.filter((l) => l.rect[1] < p.height * 0.45);
  const from = high.length ? high : p.lines;
  const size = Math.max(...from.map(sizeOf));
  const big = from.filter((l) => sizeOf(l) >= size - 0.6);
  const title = [big[0]];
  for (const l of big.slice(1)) { if (l.rect[1] - title.at(-1).rect[3] < sizeOf(l)) title.push(l); else break; }
  return { text: title.map((l) => l.text).join(' '), size, at: title[0].rect[1] / p.height };
}

const NUMBERED = /^(?:chapter|section|lecture|part)?\s*(\d+(?:\.\d+)*)\.?:?\s+[A-Z(]/i;

// The headings in a lecture: { page, text, strong, level }. A slide's title is its heading, and a page of notes can have several.
export function headings(all) {
  const pages = withoutFurniture(all);
  if (isSlides(pages)) {
    const titles = pages.map(titleOf);
    const usual = most(titles.filter((t) => t.text).map((t) => Math.round(t.size)));
    const place = most(titles.filter((t) => Math.round(t.size) === usual).map((t) => Math.round(t.at * 20)));
    return pages.map((p, k) => {
      const t = titles[k];
      const long = p.lines.reduce((n, l) => n + l.text.length, 0);
      // A slide with little on it but a title in another size or place divides the lecture.
      const divides = k > 0 && letters(t.text) && long < 130 && p.lines.length <= 5
        && (Math.round(t.size) >= usual + 2 || Math.round(t.size) <= usual - 2 || Math.abs(t.at * 20 - place) >= 3 || long <= t.text.length + 3);
      const fresh = k === 0 || bare(t.text.replace(/\d+/g, '')) !== bare(titles[k - 1].text.replace(/\d+/g, ''));
      return { page: p.n, i: p.lines[0]?.i, text: t.text, strong: divides, fresh, level: divides ? 1 : 2 };
    });
  }
  const lengths = new Map();
  for (const l of pages.flatMap((p) => p.lines)) lengths.set(Math.round(sizeOf(l) * 2) / 2, (lengths.get(Math.round(sizeOf(l) * 2) / 2) || 0) + l.text.length);
  const body = [...lengths].sort((a, b) => b[1] - a[1])[0]?.[0] || 10;
  const found = pages.flatMap((p) => (isContents(p, pages) ? [] : p.lines.flatMap((l) => {
    const { text } = l;
    if (text.length > 90 || !letters(text) || l.code !== undefined) return [];
    const number = NUMBERED.exec(text)?.[1];
    const big = sizeOf(l) >= body * 1.12;
    // "7 end" is a line of an algorithm.
    const bold = l.bold && !/^\d+:?\s+[a-z]/.test(text) && (number || !/[.,:;]$/.test(text)) && l.rect[0] - (l.side || 0) < p.width * 0.35;
    if (!big && !bold) return [];
    const level = number ? number.split('.').length : big && sizeOf(l) >= body * 1.4 ? 1 : 2;
    return [{ page: p.n, i: l.i, text, strong: big && (!!number || level === 1), fresh: true, level, high: l === p.lines[0], big }];
  })));
  // Bold words in the size of the text are all headings when there is hardly anything bigger. Otherwise only the numbered ones
  // are, such as "1.2 Drying": the rest are examples and smaller parts, and there is one on nearly every page.
  const few = found.filter((h) => h.big && h.page > pages[0].n).length < Math.max(1, pages.length / 10);
  return found.filter((h) => h.big || few || (NUMBERED.test(h.text) && h.level < 3)).map(({ big, ...h }) => h);
}

const STOP = new Set('the and for with are example examples proof cont continued revisited summary via'.split(' '));
const words = (text) => new Set((text.toLowerCase().match(/[a-z]{3,}/g) || []).map((w) => w.replace(/(ies|ing|ed|es|s)$/, '')).filter((w) => !STOP.has(w)));
const share = (a, b) => (a.size ? [...a].filter((w) => b.has(w)).length / a.size : 0.5);

// A short handout has several headings to a page, and a subtopic for each of those with enough under it. Each says where its own
// words start and stop. With more than a few in all, the pages are parts enough.
function withinPages(out, pages, dull) {
  const lines = pages.flatMap((p) => p.lines.map((l) => ({ i: l.i, page: p.n, n: l.text.split(/\s+/).length })));
  const ENOUGH = 90;
  const split = out.flatMap((s, at) => {
    if (s.headings.some((h) => /contents$/i.test(h.text) && DULL.test(h.text)) || (s.from === s.to && dull.includes(s.from))) return [s];
    const level = [1, 2, 3, 4].find((v) => s.headings.filter((h) => h.level === v).length > 1);
    const heads = s.headings.filter((h) => h.level === level);
    // The end of one idea is often at the top of the page where the next begins.
    const next = out[at + 1]?.headings[0];
    const until = next?.page === s.to + 1 ? next.i : (lines.findLast((l) => l.page <= s.to)?.i ?? 0) + 1;
    const count = (a, b) => lines.reduce((n, l) => n + (l.i >= a && l.i < b ? l.n : 0), 0);
    const groups = [];
    for (const [k, h] of heads.entries()) {
      const stop = heads[k + 1]?.i ?? until;
      const last = groups.at(-1);
      // "Introduction" goes with what comes after it, and "Summary" with what comes before.
      if (last && !DULL.test(h.text) && (VAGUE.test(h.text) || !last.named || count(last.start, last.stop) < ENOUGH || count(h.i, stop) < ENOUGH / 2)) Object.assign(last, { stop, named: last.named || !VAGUE.test(h.text) });
      else groups.push({ start: h.i, stop, named: !VAGUE.test(h.text) });
    }
    if (groups.length < 2) return [s];
    const pageOf = (i) => lines.findLast((l) => l.i <= i).page;
    return groups.map((g, k) => ({ from: k ? pageOf(g.start) : s.from, to: pageOf(g.stop - 1), start: k ? g.start : 0, stop: g.stop, headings: s.headings.filter((h) => (!k || h.i >= g.start) && h.i < g.stop) }));
  });
  return split.length <= 7 ? split : out;
}

// Where each subtopic of a lecture starts and ends: [{ from, to, headings, words }], with the words from its heading to the next one's.
// For slides, `vectors` is the matching model's for each page, when there is one.
export function sections(all, vectors = null) {
  const pages = withoutFurniture(all);
  const heads = headings(all);
  const last = all.at(-1).n;
  const parts = partsOf(pages);
  const slides = isSlides(all);
  const starts = slides ? slideStarts(pages, heads, vectors) : [...new Set(heads.filter((h) => !DULL.test(h.text)).map((h) => h.page))];
  const dull = pages.filter((p) => isContents(p, pages) || (heads.filter((h) => h.page === p.n).length === 1 && DULL.test(heads.find((h) => h.page === p.n).text)) || (!slides && !p.lines.length)).map((p) => p.n);
  const cuts = [...new Set([all[0].n, ...starts, ...dull.flatMap((n) => [n, n + 1])])].filter((n) => n <= last).sort((a, b) => a - b);
  const most = slides ? 20 : 8;
  let out = cuts.flatMap((from, k) => {
    const to = (cuts[k + 1] ?? last + 1) - 1;
    // Nobody marked where a long run divides, so it is cut into even pieces.
    const pieces = Math.ceil((to - from + 1) / most);
    const step = Math.ceil((to - from + 1) / pieces);
    return Array.from({ length: pieces }, (_, i) => [from + i * step, Math.min(to, from + (i + 1) * step - 1)]);
  }).filter(([from, to]) => to >= from).map(([from, to]) => ({ from, to, headings: heads.filter((h) => h.page >= from && h.page <= to && h.text) }));
  // A title slide with a lot on it, such as its licence, goes with what comes after it.
  if (slides && out.length > 1 && out[0].to === out[0].from && !dull.includes(out[0].from) && !dull.includes(out[1].from)) out.splice(0, 2, { from: out[0].from, to: out[1].to, headings: [...out[0].headings, ...out[1].headings] });
  if (!slides) out = withinPages(out, pages, dull);
  for (const s of out) {
    const mine = pages.filter((p) => p.n >= s.from && p.n <= s.to);
    const long = mine.reduce((n, p) => n + p.lines.reduce((m, l) => m + l.text.length, 0), 0);
    // Pages with nothing to learn on them: contents, references, and a title page.
    s.skip = mine.every((p) => dull.includes(p.n)) || s.headings.some((h) => DULL.test(h.text)) || (s.from === all[0].n && s.to === s.from && all.length > 1 && long < (slides ? 250 : dull.includes(s.to + 1) ? 600 : 120));
    const [a, b] = [s.headings[0]?.page === s.from ? s.headings[0].i : 0, heads.find((h) => h.page > s.to)];
    const ends = pages.filter((p) => p.n >= s.from && p.n <= (b?.page === s.to + 1 ? b.page : s.to));
    s.words = ends.map((p) => withListings(p.lines.filter((l) => (s.stop ? l.i >= s.start && l.i < s.stop : l.i >= a && (!b || b.page > s.to + 1 || l.i < b.i))))).join('\n\n').trim();
    // A part that is all one subtopic has its name already.
    const part = slides && [...parts].filter(([n, x]) => x.part && n >= s.from && n <= s.to);
    if (part?.length === 1 && (parts.get(s.to + 1)?.part || s.to === last)) {
      const { text } = part[0][1];
      // The title on the slide often says it in full.
      s.called = s.headings.find((h) => h.strong && h.text.length < 60 && h.text.startsWith(text))?.text || text;
    }
    s.practice = !s.skip && s.headings.length > 0 && s.headings.every((h) => PRACTICE.test(h.text));
  }
  if (slides) return out;
  // The end of one idea is often at the top of the page where the next begins.
  return out.map(({ start, stop, ...s }, k) => (stop || s.skip || !out[k + 1] || out[k + 1].skip || out[k + 1].headings[0]?.high !== false || out[k + 1].from !== s.to + 1 ? s : { ...s, to: s.to + 1 }));
}

const grows = (a, b) => { const has = new Set(b.lines.map((l) => bare(l.text))); return a.lines.length > 0 && a.lines.length <= b.lines.length + 1 && a.lines.filter((l) => has.has(bare(l.text))).length >= a.lines.length * 0.8; };

const middleOf = (vectors) => vectors[0].map((_, i) => vectors.reduce((n, v) => n + v[i], 0) / vectors.length);
// How much less alike the three slides before a place and the three after it are than they are at the places around it, and
// whether that is the lowest just there.
function dips(vectors) {
  const close = vectors.map((_, k) => (k ? alike(middleOf(vectors.slice(Math.max(0, k - 3), k)), middleOf(vectors.slice(k, k + 3))) : 1));
  const around = (a, b) => Math.max(...close.slice(Math.max(1, a), b));
  return close.map((c, k) => ({ by: k ? around(k - 4, k + 1) + around(k, k + 5) - 2 * c : 0, lowest: c <= Math.min(close[k - 1] ?? 1, close[k + 1] ?? 1) }));
}

// The parts that a file's own bookmarks divide it into, as slides made with LaTeX have: Map of page to { text, part }, where `part`
// is for a whole part and not for a piece of one. PowerPoint can bookmark every slide, which says nothing.
function partsOf(pages) {
  const all = pages.flatMap((p) => (p.marks || []).map((m) => ({ ...m, page: p.n })));
  const at = (depth) => new Map(all.filter((m) => m.depth === depth).map((m) => [m.page, m.text]));
  const top = [0, 1, 2].find((d) => at(d).size > 1);
  if (top === undefined || at(top).size > pages.length / 2) return new Map();
  const under = at(top + 1);
  return new Map([...(under.size + at(top).size <= pages.length / 2 ? under : []), ...at(top)].map(([page, text]) => [page, { text, part: at(top).has(page) }]));
}
// What a lecture starts with before it gets to anything new.
const FRONT = /^(?:last (?:time|week|lecture)|previously|(?:today|agenda|outline|overview|plan|contents|aims|objectives)\b.{0,30}|(?:learning|lecture) (?:outcomes?|objectives?|aims|goals)|recap\b.{0,30}|what we(?:'|’)?(?:ll| will) cover.*)\W*$/i;

// How much each clue counts for starting a subtopic at a slide, learned from 21 openly licensed lectures from several
// universities, divided by hand. `unseen` stands in for the matching model's two when it wasn't asked.
const COUNTS = { always: -2.3, divides: 1.5, fresh: 1.35, said: -1.95, again: 0.3, goesOn: -0.8, afterTitle: -0.85, part: 6, piece: 1.5, within: -2.5, dip: 4.3, lowest: 0.85, unseen: 1 };
// A lecture on only a few slides still has a few ideas in it, so its subtopics are shorter.
const LONG = { most: 7, usual: (slides) => Math.min(7, Math.max(2.5, slides / 4)), strict: 0.4, least: 2 };

// Weighs up the clues for a cut before each slide, then finds the set of cuts that fits them best with lengths that make sense.
function slideStarts(every, allHeads, everyVector) {
  // A slide that appears bit by bit is one slide.
  let kept = every.map((p, k) => k).filter((k) => !k || !grows(every[k - 1], every[k]));
  // The plan and the reminder of last time go with the first subtopic, and say nothing about how long it is.
  const front = kept.findIndex((k) => k && every[k].lines.some((l) => letters(l.text)) && !FRONT.test(allHeads[k].text));
  if (front > 1) kept = kept.slice(front);
  const [pages, heads] = [every, allHeads].map((list) => kept.map((k) => list[k]));
  const dip = everyVector && dips(kept.map((k) => everyVector[k]));
  const names = heads.map((h) => words(h.text));
  const parts = partsOf(every);
  // A part that is no longer than most subtopics is one.
  const open = [...parts].filter(([, x]) => x.part).map(([at]) => at).sort((a, b) => a - b);
  const inShort = (at) => { const k = open.findLastIndex((x) => x <= at); return k >= 0 && open[k] !== at && (open[k + 1] ?? every.at(-1).n + 1) - open[k] <= LONG.most; };
  const near = (from, to) => new Set(names.slice(Math.max(0, from), Math.max(0, to)).flatMap((s) => [...s]));
  const n = pages.length;
  const usual = LONG.usual(n);
  // Subtopics that are shorter than in the lectures these were learned from start more often.
  const often = Math.log((LONG.most - 1) / (usual - 1));
  const odds = pages.map((p, k) => {
    if (!k) return 0;
    const h = heads[k];
    // A picture by itself belongs with what was being said.
    if (!p.lines.some((l) => letters(l.text))) return -5;
    return COUNTS.always + often + (h.strong ? COUNTS.divides : 0) + (h.fresh ? COUNTS.fresh : 0)
      + COUNTS.said * share(names[k], near(k - 4, k)) + COUNTS.again * share(names[k], near(k + 1, k + 5))
      + (/\b(examples?|proof|cont\.?|continued|summary|exercises?|questions?|optional|recall|solution|analysis)\b/i.test(h.text) ? COUNTS.goesOn : 0)
      // A title slide belongs with what comes after it.
      + (heads[k - 1].strong ? COUNTS.afterTitle : 0)
      + (parts.has(p.n) ? COUNTS[parts.get(p.n).part ? 'part' : 'piece'] : 0)
      + (inShort(p.n) ? COUNTS.within : 0)
      + (dip ? COUNTS.dip * dip[k].by + (dip[k].lowest ? COUNTS.lowest : 0) : COUNTS.unseen);
  });
  const best = [0];
  const back = [0];
  for (let to = 1; to <= n; to += 1) {
    best[to] = -Infinity;
    for (let from = 0; from < to; from += 1) {
      if ((from || front > 1) && to - from < LONG.least) continue;
      const score = best[from] + (from ? odds[from] : 0) - LONG.strict * (Math.log(to - from) - Math.log(usual)) ** 2;
      if (score > best[to]) { best[to] = score; back[to] = from; }
    }
  }
  const cuts = [];
  for (let at = n; at; at = back[at]) cuts.push(pages[back[at]].n);
  return front > 1 ? [every[0].n, ...cuts.reverse().slice(1)] : cuts.reverse();
}

const VAGUE = /^(?:introduction|overview|summary|recap|review|motivation|definitions?|theorems?|lemma|proof|examples?|remarks?|notes?|background|outline|discussion|conclusion|results?|warning|last (?:time|week|lecture)|today|agenda|plan|aims|objectives|learning (?:outcomes?|objectives?)|problems?|solutions?|goal|copyright|key ideas?)?\W*\d*\W*$/i;
// Words in big type that are a sentence, or only a number, and not a name.
const SAID = /^(?:we|in (?:summary|conclusion|this|other)|now|the (?:next|following|above)|let|this|these|here|so|then|suppose|assume|recall|note|notice|consider|it|there (?:is|are|was|were)|if|thus|hence|therefore|finally|as)\b|^(?:chapter|section|part|lecture|week|unit|topic)\s*[\d.]*$|(?:\S+\s+){9}|\.\.\.$|…$/i;
// The name a lecture's own headings give a subtopic, leaving out the title of the whole lecture on the first slide, or '' when they don't say what it is about.
// A handout's own title says what it is about after what it is: "Handout for week 4: Kettles".
const TITLED = /^(?:handout|worksheet|(?:lecture |class )?notes|week|unit|topic|lecture|reading)\b[^:]{0,30}:\s+(?=\S{3})/i;
const CODE = /^[A-Z]{2,5}[- ]?\d{2,5}[A-Z]?\b/;
export function titleFrom(section) {
  const title = section.headings.find((h) => TITLED.test(h.text))?.text.replace(TITLED, '').trim();
  return title && !VAGUE.test(title) && !SAID.test(title) && title.length < 70 ? title : '';
}
export function nameFrom(section, slides) {
  const called = section.called?.replace(/^\d+(?:\.\d+)*[.:]?\s+/, '').trim();
  if (called && letters(called) && !DULL.test(called) && called.length < 70 && !VAGUE.test(called) && !/[=$\\{}]/.test(called)) return called;
  // Under the title of numbered notes, the first number is where its first part starts.
  const title = !slides && !section.headings.some((h) => /^1(?:\.\d+)*[.:]?\s+\p{Lu}/u.test(h.text)) && titleFrom(section);
  if (title) return title;
  const said = section.headings.filter((h) => (slides ? h.strong && h.page > 1 : !TITLED.test(h.text))).map((h) => ({ ...h, name: h.text.replace(/^(?:chapter|section|part|lecture)?\s*\d+(?:\.\d+)*[.:]?\s+/i, '').replace(/[\s.:*]+$/, '').trim() }))
    .filter((h) => letters(h.name) && !CODE.test(h.name) && !VAGUE.test(h.name) && !SAID.test(h.name) && !SAID.test(h.text) && !/^(?:definition|theorem|lemma|proof|example|corollary|proposition|remark|exercise|problem)\b/i.test(h.name) && h.name.length < 70 && !/[=$\\{}]|\s[a-z]\s*[(,]/.test(h.name));
  // The chapter's title says less than the first heading under it.
  const deep = said.filter((h) => h.level > 1);
  const list = (deep.length ? deep : said).map((h) => h.name);
  // A large formula on a line of its own, such as "cos(3x) dx", looks like a heading, but a real one starts with a capital.
  const real = list.filter((n) => /^[\p{Lu}\d]/u.test(n));
  const names = [...new Set(real.length ? real : list)].slice(0, slides ? 1 : 2);
  const both = names.join(names.some((n) => / and /.test(n)) ? ', ' : ' and ');
  return both.length < 80 ? both : names[0];
}

// The chapters of a long file, which become its topics: [{ page, text }], or none when it is one lecture.
export function chapters(all) {
  if (isSlides(all) || all.length < 12) return [];
  const top = headings(all).filter((h) => h.level === 1 && h.strong && !DULL.test(h.text));
  const pages = [...new Set(top.map((h) => h.page))];
  return pages.length >= 3 && all.length / pages.length >= 3 ? pages.map((page) => ({ page, text: top.find((h) => h.page === page).text })) : [];
}

// ---------- Questions ----------

const NAMES = ['Question', 'Exercise', 'Problem', 'Task', 'Activity', 'Q'];
const WORDS = 'one two three four five six seven eight nine ten eleven twelve'.split(' ');
const ROMAN = 'i ii iii iv v vi vii viii ix x xi xii xiii xiv xv'.split(' ');
const STYLES = [
  ...NAMES.map((w) => ({ kind: 'named', rule: new RegExp(`^\\W{0,3}${w}\\.?\\s*([A-Z]?\\d+(?:\\.\\d+)*(?![\\d])|(?:${WORDS.join('|')}|[IVX]+)\\b)`, 'i') })),
  { kind: 'letter', rule: /^\W{0,3}(?:Question|Exercise|Problem|Task|Activity|QUESTION|EXERCISE|PROBLEM|TASK)\s+([A-Z])\b(?!\s+[a-z]+ing\b)/ },
  { kind: 'dot', rule: /^\W{0,3}(\d+)\s*[.):](?:\s|$)/ },
  // Sheets with no line for the question itself, which start at its first part.
  { kind: 'part', rule: /^\W{0,3}(\d+)\s*(?:\(?[aA][).]|\(?i\)|(?=\s[A-Z]))/ },
  { kind: 'brackets', rule: /^\W{0,3}\((\d+)\)(?:\s|$)/ },
  { kind: 'plain', rule: /^\W{0,3}(\d+)\s+(?=[A-Z(])/ },
  { kind: 'decimal', rule: /^\W{0,3}(\d+\.\d+)\b/ },
  { kind: 'roman', rule: /^\W{0,3}([IVX]+)[.)](?:\s|$)/ },
];
// "Two", "II" and "2" are all 2.
function numberOf(said) {
  const at = [WORDS, ROMAN].map((list) => list.indexOf(said.toLowerCase())).find((i) => i >= 0);
  return at === undefined ? said : String(at + 1);
}
// Where a number comes in the count: 3 for "3", "1.3" and "C".
const place = (number) => (/^[A-Z]$/.test(number) ? number.charCodeAt(0) - 64 : Number(number.split('.').at(-1).replace(/\D/g, '')));
// The number of an equation, at the other end of its line.
const ofEquation = (l, all) => /^\(\d+(?:\.\d+)*[a-z]?\)$/.test(l.text) && all.some((o) => o !== l && !o.side === !l.side && o.rect[2] < l.rect[0] && o.rect[1] < l.rect[3] && o.rect[3] > l.rect[1]);
// Numbers often start again after one of these.
const SECTION = /^\W*(?:section|part)\s+(?:[A-Z]|\d{1,2}|[IVX]+)\b(?!\s+of\b).{0,80}$/i;
// With a capital, because a sentence can run on to a line that starts with "solutions."
const SOLVED = /^\W*(?:(?:Sample|Model|Official|Worked|SAMPLE|MODEL) )?(?:Solutions?|Answers?|Ans|Sol|SOLUTIONS?|ANSWERS?)\b\s*(?:[.:(]|to\b|\d|$)/;
// A heading for what comes next, left at the end of the question before it.
const HEADING = /^\W*\d*\.?\s*(?:un)?assessed\s+(?:problems|exercises|questions).{0,30}$|^\W*(?:section|part)\s+[A-Z\d]\b.{0,60}$|^\W*(?:(?:un)?assessed|further|extra|optional|harder|warm[- ]?up)?\s*(?:exercises|problems|questions)\W*$|^\W*end of (?:paper|questions?|exam).{0,20}$/i;

// What can come after the last question, and isn't part of it.
const AFTER = /^\W*(?:\d+\.?\s+)?(?:references|bibliography|further reading|works cited)\W*$/i;

// A heading that says the rest of the file is answers.
const ANSWERS = /^\W*(?:\d+\.?\s+)?(?:full |sample |model |official |worked )?(?:solutions|answers)(?:\s+(?:to|for)\s+(?!(?:exercise|question|problem|q)\b\.?\s*\d).{0,50})?\W*$/i;

// Some of a file's lines, with every page still there so that places don't change.
const only = (pages, keep) => { let i = 0; return pages.map((p) => ({ ...p, lines: p.lines.map((l) => { i += 1; return { ...l, i: l.i ?? i }; }).filter(keep) })); };

// Splits a file in two where its answers begin. The second half is null when there is no such place.
export function halves(all) {
  const lines = withoutFurniture(all).flatMap((p) => p.lines);
  const first = mainQuestions(all)[0]?.i ?? Infinity;
  const at = lines.find((l) => l.i > first && ANSWERS.test(l.text));
  return at && mainQuestions(only(all, (l) => l.i < at.i)).length ? [only(all, (l) => l.i < at.i), only(all, (l) => l.i > at.i)] : [all, null];
}

// The main questions of a sheet: the way of numbering, and the left edge, whose numbers count up over the most of it.
export function mainQuestions(all) {
  let pages = withoutFurniture(all);
  // A heading the questions come after. One that is there again and again belongs to each question.
  const heads = pages.flatMap((p) => p.lines).filter((l) => /^(exercises|problems|questions|review questions)\W*$/i.test(l.text));
  const head = heads.length < 3 && heads[0];
  if (head) pages = pages.map((p) => ({ ...p, lines: p.lines.filter((l) => l.i > head.i) }));
  const height = all[0]?.height || 800;
  // How far the right-hand column is from the left one, so that questions line up across both.
  const across = all.map((p) => { const edge = (right) => Math.min(...p.lines.filter((l) => !!l.side === right).map((l) => l.rect[0])); return p.lines.some((l) => l.side) && p.lines.some((l) => !l.side) ? edge(true) - edge(false) : 0; });
  const headed = pages.flatMap((p) => p.lines).filter((l) => SECTION.test(l.text)).map((l) => l.i);
  let best = [];
  let top = 0;
  let named = null;
  const others = [];
  for (const { kind, rule } of STYLES) {
    const found = pages.flatMap((p, at) => p.lines.flatMap((l) => {
      const m = rule.exec(l.text);
      return m && !(kind === 'named' && /continue|starts on|overleaf/i.test(l.text)) && !ofEquation(l, p.lines) ? [{ i: l.i, at, y: l.rect[1], x: l.rect[0] - (l.side ? across[at] || l.side : 0), number: kind === 'letter' ? m[1] : numberOf(m[1]), last: place(kind === 'letter' ? m[1] : numberOf(m[1])), text: l.text, bold: !!l.bold }] : [];
    }));
    for (const left of new Set(found.map((f) => Math.round(f.x)))) {
      const column = [];
      for (const f of found) {
        const off = Math.abs(f.x - left);
        const [before] = column.slice(-1);
        // A question that starts a paragraph is often indented when one after a picture or some code isn't. A step in a list has
        // the one before it just above it.
        if (off <= (/^[\w(]/.test(f.text) ? 9 : 20) || (off < 26 && before?.last === f.last - 1 && !found.some((g) => g.i > before.i && g.i < f.i && g.last === f.last - 1 && Math.abs(g.x - f.x) < 5))) column.push(f);
      }
      let runs = [];
      let run = [];
      for (const f of column) {
        if (run.length && f.last === run.at(-1).last + 1) run.push(f);
        else if (f.last === 1) { if (run.length) runs.push(run); run = [f]; }
        // A sheet can carry on from the one before it.
        else if (!run.length && !runs.length && f.last < 100) run = [f];
      }
      if (run.length) runs.push(run);
      // The first is often not indented when the others are.
      const ahead = runs[0]?.[0].last === 2 && found.findLast((f) => f.last === 1 && f.i < runs[0][0].i && Math.abs(f.x - runs[0][0].x) < 30);
      if (ahead) runs[0].unshift(ahead);
      const opens = new Set(headed.map((i) => runs.find((r) => r[0].i > i && r[0].i < i + 12)).filter(Boolean));
      runs = runs.filter((r) => (r[0].last === 1 ? r.length >= 2 || kind === 'named' || (opens.has(r) && opens.size > 1) : r.length >= 3 && kind !== 'plain' && kind !== 'decimal'));
      if (runs.some((r) => r[0].last === 1)) runs = runs.filter((r) => r[0].last === 1);
      if (kind !== 'named' && runs.length) {
        // A list inside a question starts from 1 again. The longest run is the questions, and another only counts beside it.
        const long = runs.reduce((a, b) => (b.length > a.length ? b : a));
        runs = runs.filter((r) => r === long || (opens.size > 1 && opens.has(r)) || (long.length >= 3 && r.length === long.length && (r[0].i > long.at(-1).i || r.at(-1).i < long[0].i)));
      }
      const got = runs.flat();
      if (!got.length) continue;
      const spread = (got.at(-1).at + got.at(-1).y / height) - (got[0].at + got[0].y / height);
      const score = got.length * 0.35 + (10 * spread) / all.length + ({ named: 1.5, decimal: -3 }[kind] || 0) + (got.filter((g) => g.bold).length > got.length / 2 ? 1 : 0) - left / 400;
      if (kind === 'named' && got.length >= 3 && spread > (named?.spread || 0)) named = { got, spread };
      others.push({ got, left });
      if (score > top) { top = score; best = got; }
    }
  }
  // Steps inside each question, further in and starting from 1 again each time, are not the questions.
  const from = Math.min(...best.map((b) => b.x));
  const restarts = best.filter((b) => b.last === 1);
  const around = restarts.length > 1 && others.filter((o) => o.left < from - 8 && o.got.length >= restarts.length)
    .find((o) => restarts.every((r, k) => o.got.some((q) => q.i <= r.i && q.i > (restarts[k - 1]?.i ?? -1))));
  if (around) return around.got;
  // "Exercise 1", "Exercise 2" all the way through are the questions, however many lists are inside them.
  if (named && best.length > named.got.length && named.spread > all.length * 0.6) return named.got;
  return best;
}

// The part of a sheet under "Assessed problems", when the rest of it is for practice and nothing there is solved: the places of its
// first line and its last, or null. Those are to hand in, so they are left out and nothing answers them.
const ASSESSED = /^\W*\d*\.?\s*assessed\s+(?:problems|exercises|questions)\b.{0,30}$/i;
export function assessedPart(all) {
  const lines = withoutFurniture(all).flatMap((p) => p.lines);
  const at = lines.findIndex((l) => ASSESSED.test(l.text));
  if (at < 0) return null;
  const stop = lines.findIndex((l, k) => k > at && HEADING.test(l.text) && !ASSESSED.test(l.text));
  const mine = lines.slice(at, stop < 0 ? undefined : stop);
  const rest = lines.filter((l) => !mine.includes(l));
  if (mine.some((l) => SOLVED.test(l.text)) || !mainQuestions(only(all, (l) => rest.some((x) => x.i === l.i))).length) return null;
  return [mine[0].i, mine.at(-1).i];
}

// Each question on a sheet, from its first line to the next one's: { number, lines, solution }, as places in the file.
// `starts` is given when the plain rules found none and something else did.
export function findQuestions(given, found = null) {
  const due = !found && assessedPart(given);
  const all = due ? only(given, (l) => l.i < due[0] || l.i > due[1]) : given;
  const starts = found || mainQuestions(all);
  const lines = withoutFurniture(all).flatMap((p) => p.lines);
  const taken = new Set();
  const sizes = new Map(lines.map((l) => [l.i, sizeOf(l)]));
  return starts.map((s, k) => {
    const mine = lines.filter((l) => l.i >= s.i && l.i < (starts[k + 1]?.i ?? Infinity));
    const after = mine.findIndex((l, i) => i && AFTER.test(l.text));
    if (after > 0) mine.length = after;
    while (mine.length > 1 && HEADING.test(mine.at(-1).text)) mine.pop();
    // After the last one there may be something else, under a heading of its own.
    const next = k === starts.length - 1 ? mine.findIndex((l, i) => i > 0 && sizeOf(l) > Math.max(...starts.map((x) => sizes.get(x.i) || 0)) * 1.15 && letters(l.text) && !/^\W*(?:\w{1,3}[).]|part|figure|fig|table|hint|note|data|question|solution|answer)\b/i.test(l.text)) : -1;
    if (next > 0 && !mine.slice(next).some((l) => SOLVED.test(l.text))) mine.length = next;
    const out = { number: s.number, lines: [], solution: [] };
    // Two papers in one file can both have a question 1.
    for (let n = 2; taken.has(out.number); n += 1) out.number = `${s.number} (${n})`;
    taken.add(out.number);
    let solving = false;
    let want = 97;
    for (const l of mine) {
      const part = /^\W?([a-z])\s*[).]/.exec(l.text)?.[1];
      if (SOLVED.test(l.text) && l !== mine[0]) solving = true;
      // Back to the question when its next part starts. Steps labelled (a) in the answer to one without parts are still the answer.
      else if (part && part.charCodeAt(0) === want && want > 97) solving = false;
      if (!solving && part?.charCodeAt(0) === want) want += 1;
      out[solving ? 'solution' : 'lines'].push(l.i);
    }
    return out;
  });
}

// Where the answer to each question is: Map of number to places in the file. `numbers` are the questions' own.
export function findSolutions(all, numbers) {
  const [front, rest] = halves(all);
  // When the file lists its questions first, its answers go with those, and a slip in their numbering can be seen.
  const own = rest ? findQuestions(front).map((q) => q.number) : [];
  if (!own.some((n) => numbers.some((m) => tidy(m) === tidy(n)))) return answersIn(rest || all, numbers);
  const found = answersIn(rest, own);
  return new Map(numbers.flatMap((n) => [...found].filter(([m]) => tidy(m) === tidy(n)).map(([, lines]) => [n, lines])));
}

function answersIn(pages, numbers) {
  let known = new Map(numbers.map((n) => [tidy(n), n]));
  const lines = withoutFurniture(pages).flatMap((p) => p.lines);
  const named = [];
  for (const l of lines) {
    const n = /^\W*(?:solutions?|answers?)\s*(?:to|for|of)?\s*(?:exercise|question|problem|q)?\.?\s*([A-Z]?\d+(?:\.\d+)*)/i.exec(l.text)?.[1];
    if (n && !named.some((x) => x.number === n)) named.push({ i: l.i, number: n });
  }
  const main = mainQuestions(pages);
  const fits = (list) => list.filter((x) => known.has(tidy(x.number)));
  // The answers' section number is often not the questions': 2.4 is answered in 3.4.
  const last = (n) => String(n).split('.').at(-1);
  if (!fits(named).length && !fits(main).length && new Set(numbers.map(last)).size === numbers.length) {
    known = new Map(numbers.map((n) => [last(n), n]));
    for (const x of [...named, ...main]) x.number = last(x.number);
  }
  // Answers to only one or two of the questions make no run to go by, so their numbers alone have to do.
  const loose = lines.flatMap((l) => { const n = /^\W{0,3}(\d+(?:\.\d+)*)\s*[.):]/.exec(l.text)?.[1]; return n && known.has(tidy(n)) ? [{ i: l.i, number: n }] : []; });
  // Nor do they when some are missing, such as answers to questions 1, 2 and 4 only.
  const gaps = loose.length > fits(main).length && loose.every((x, k) => !k || place(x.number) > place(loose[k - 1].number)) && main.every((x) => loose.some((y) => y.i === x.i));
  const starts = fits(named).length >= Math.min(2, numbers.length) ? fits(named) : fits(main).length && !gaps ? main : loose;
  const out = new Map();
  for (const q of findQuestions(pages, starts)) {
    const number = known.get(tidy(q.number));
    // When the question is written out again above its answer, only the answer is kept.
    if (number !== undefined && !out.has(number)) out.set(number, starts[0] !== named[0] && q.solution.length ? q.solution : [...q.lines, ...q.solution].sort((a, b) => a - b));
  }
  return out;
}
const tidy = (n) => String(n).toLowerCase().replace(/[^a-z0-9]+/g, '-');

// [3, 4, 5, 9] with the letter Q as "Q3-Q5, Q9".
export function asRanges(list, letter) {
  const runs = [];
  for (const i of [...list].sort((a, b) => a - b)) { if (runs.at(-1)?.[1] === i - 1) runs.at(-1)[1] = i; else runs.push([i, i]); }
  return runs.map(([a, b]) => (a === b ? `${letter}${a}` : `${letter}${a}-${letter}${b}`)).join(', ');
}
