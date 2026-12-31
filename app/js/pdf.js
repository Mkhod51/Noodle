// Draws course PDFs. Two shapes: a run of pages you scroll through, and one cropped question.
import { inkBox, toLines } from './setup/lines.js';
import * as pdfjs from '../../node_modules/pdfjs-dist/build/pdf.min.mjs';

const LIB = new URL('../../node_modules/pdfjs-dist/', import.meta.url).href;
pdfjs.GlobalWorkerOptions.workerSrc = `${LIB}build/pdf.worker.min.mjs`;

const url = (file) => `noodle://app/assets/${file.split('/').map(encodeURIComponent).join('/')}`;
const files = new Map();

function open(file) {
  if (!files.has(file)) {
    const doc = pdfjs.getDocument({
      url: url(file), cMapUrl: `${LIB}cmaps/`, standardFontDataUrl: `${LIB}standard_fonts/`, wasmUrl: `${LIB}wasm/`, iccUrl: `${LIB}iccs/`, isEvalSupported: false,
    }).promise;
    doc.catch(() => files.delete(file));
    files.set(file, doc);
  }
  return files.get(file);
}

const sharpness = () => Math.min(3, Math.max(2, window.devicePixelRatio || 1));

// One page, or one rectangle [left, top, right, bottom] of it in PDF points.
class Sheet {
  constructor(file, page, rect, kind = 'page', links = null) {
    Object.assign(this, { file, number: page, rect, kind, drawn: 0, task: null, near: false });
    this.links = links;
    this.el = document.createElement('div');
    this.el.className = `sheet ${kind}`;
    this.shape(rect ? rect[2] - rect[0] : 612, rect ? rect[3] - rect[1] : 792);
    // Questions come from different papers. Showing them at one scale keeps their text the same size.
    if (kind === 'crop') this.el.style.width = `${Math.min(100, this.w / 4.6)}%`;
  }

  shape(w, h) {
    this.w = w;
    this.h = h;
    this.el.style.aspectRatio = `${w} / ${h}`;
  }

  async size() {
    if (this.page) return;
    this.page = await (await open(this.file)).getPage(this.number);
    if (!this.rect) {
      const v = this.page.getViewport({ scale: 1 });
      this.shape(v.width, v.height);
    }
  }

  async draw() {
    const width = this.el.clientWidth;
    if (!width || this.drawn === width) return;
    this.drawn = width;
    try {
      await this.size();
      if (!this.near || this.drawn !== width) return;
      this.task?.cancel();
      const scale = width / this.w;
      const [x, y] = this.rect || [0, 0];
      const k = sharpness();
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(width * k);
      canvas.height = Math.round(this.h * scale * k);
      const viewport = this.page.getViewport({ scale: scale * k, offsetX: -x * scale * k, offsetY: -y * scale * k });
      const task = this.page.render({ canvas, viewport });
      this.task = task;
      await task.promise;
      if (this.task !== task) return;
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', `Page ${this.number}`);
      // Only a page's first picture fades in. A sharper one just takes its place, and moving it doesn't fade it again.
      const old = this.el.querySelector('canvas');
      const still = () => { canvas.style.animation = 'none'; };
      if (old) still(); else canvas.addEventListener('animationend', still);
      old?.remove();
      this.el.prepend(canvas);
      this.el.classList.add('ready');
      if (this.kind === 'page') await this.text(scale, x, y);
    } catch (e) {
      if (e?.name === 'RenderingCancelledException') return;
      this.drawn = 0;
      this.el.classList.add('failed');
      this.el.textContent = e?.name === 'ResponseException' || e?.name === 'MissingPDFException' ? 'This file is missing from the module’s folder.' : 'This page could not be shown.';
    }
  }

  // Invisible text over the picture, so you can select and copy.
  async text(scale, x, y) {
    this.el.querySelector('.textLayer')?.remove();
    const layer = document.createElement('div');
    layer.className = 'textLayer';
    layer.style.setProperty('--total-scale-factor', scale);
    layer.style.setProperty('--scale-factor', scale);
    layer.style.translate = `${-x * scale}px ${-y * scale}px`;
    this.el.append(layer);
    await new pdfjs.TextLayer({ textContentSource: this.page.streamTextContent(), container: layer, viewport: this.page.getViewport({ scale }) }).render();
    if (this.links && layer.isConnected) this.link(layer);
  }

  // Page numbers on contents and index pages become buttons that jump there.
  link(layer) {
    this.el.querySelectorAll('.page-link').forEach((x) => x.remove());
    const home = this.el.getBoundingClientRect();
    const range = document.createRange();
    const spans = [...layer.querySelectorAll('span')].filter((s) => s.firstChild?.nodeType === 3).map((s) => {
      const box = s.getBoundingClientRect();
      return { text: s.textContent, node: s.firstChild, left: box.left, right: box.right, top: box.top, bottom: box.bottom };
    });
    for (const hit of this.links.find(spans)) {
      range.setStart(hit.node, hit.start);
      range.setEnd(hit.node, hit.end);
      const box = range.getBoundingClientRect();
      const left = hit.left ?? box.left;
      const a = document.createElement('button');
      a.type = 'button';
      a.className = `page-link${hit.left === undefined ? '' : ' row'}`;
      a.setAttribute('aria-label', `Go to page ${hit.page}`);
      a.title = `Go to page ${hit.page}`;
      a.style.cssText = `left:${left - home.left}px;top:${box.top - home.top}px;width:${box.right - left}px;height:${box.height}px`;
      a.addEventListener('click', () => this.links.go(hit.page));
      this.el.append(a);
    }
  }

  clear() {
    this.task?.cancel();
    this.task = null;
    this.drawn = 0;
    this.el.replaceChildren();
    this.el.classList.remove('ready');
  }
}

// What a page says, as text, with its lines kept apart. Empty for a page that isn't there.
export async function pageText(file, number) {
  const doc = await open(file);
  if (number < 1 || number > doc.numPages) return '';
  const { items } = await (await doc.getPage(number)).getTextContent();
  return items.map((i) => i.str + (i.hasEOL ? '\n' : '')).join('').trim();
}

// A page as a JPEG in base64, for the study assistant to look at.
export async function pagePicture(file, number, width = 1200) {
  const page = await (await open(file)).getPage(number);
  const viewport = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  await page.render({ canvas, viewport }).promise;
  return canvas.toDataURL('image/jpeg', 0.85).split(',')[1];
}

const lineCache = new Map();

export const pageCount = async (file) => (await open(file)).numPages;

// A page's size and its lines of text, each with where it is: [left, top, right, bottom] in points.
export async function pageLines(file, number) {
  const key = `${file}#${number}`;
  if (!lineCache.has(key)) {
    lineCache.set(key, readLines(file, number));
    lineCache.get(key).catch(() => lineCache.delete(key));
    if (lineCache.size > 400) lineCache.delete(lineCache.keys().next().value);
  }
  return lineCache.get(key);
}

async function readLines(file, number) {
  const page = await (await open(file)).getPage(number);
  const view = page.getViewport({ scale: 1 });
  const { items } = await page.getTextContent();
  return { width: view.width, height: view.height, lines: toLines(items, (x, y) => view.convertToViewportPoint(x, y)) };
}

// The same page with its bold lines marked, for finding headings. It takes longer, because the fonts have to be read.
export async function pageLook(file, number) {
  const page = await (await open(file)).getPage(number);
  const view = page.getViewport({ scale: 1 });
  const [{ items }] = await Promise.all([page.getTextContent(), page.getOperatorList()]);
  const bold = (name) => { if (!page.commonObjs.has(name)) return false; const font = page.commonObjs.get(name); return !!(font.bold || font.black) || /bold|black|heavy|cmbx/i.test(font.name || ''); };
  return { width: view.width, height: view.height, lines: toLines(items.map((i) => (i.fontName && bold(i.fontName) ? { ...i, bold: true } : i)), (x, y) => view.convertToViewportPoint(x, y)) };
}

// How each page of a book starts, or its bookmarks when it has enough of them.
export async function pageStarts(file) {
  const doc = await open(file);
  const outline = await doc.getOutline().catch(() => null);
  const marks = [];
  const walk = async (list, depth) => {
    for (const x of list || []) {
      const dest = typeof x.dest === 'string' ? await doc.getDestination(x.dest) : x.dest;
      const at = dest && await (typeof dest[0] === 'object' ? doc.getPageIndex(dest[0]) : Promise.resolve(dest[0])).catch(() => null);
      if (Number.isInteger(at)) marks.push({ page: at + 1, text: `${'  '.repeat(depth)}${x.title.trim()}` });
      if (depth < 3) await walk(x.items, depth + 1);
    }
  };
  await walk(outline, 0);
  if (marks.length >= 20) return marks.sort((a, b) => a.page - b.page);
  const starts = [];
  for (let n = 1; n <= doc.numPages; n += 1) {
    const { lines } = await pageLines(file, n);
    const text = lines.slice(0, 3).map((l) => l.text.trim()).filter(Boolean).join(' / ').slice(0, 110);
    if (text) starts.push({ page: n, text });
  }
  return starts;
}

// The part of a rectangle with something drawn in it, or null when it is blank. The page's own colour is
// whatever its edge is, so a slide with a dark background works too.
export async function inkIn(file, number, [left, top, right, bottom]) {
  const page = await (await open(file)).getPage(number);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(right - left));
  canvas.height = Math.max(1, Math.round(bottom - top));
  await page.render({ canvas, viewport: page.getViewport({ scale: 1, offsetX: -left, offsetY: -top }) }).promise;
  const box = inkBox(canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height));
  return box && [left + box[0], top + box[1], left + box[2], top + box[3]];
}

// Draws sheets just before they scroll into view and forgets them once they are far away,
// so a 500 page textbook costs no more memory than a short one.
export function createViewer(scroller) {
  const sheets = new Map();
  const seen = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const sheet = sheets.get(e.target);
      if (!sheet) continue;
      sheet.near = e.isIntersecting;
      if (sheet.near) sheet.draw(); else sheet.clear();
    }
  }, { root: scroller, rootMargin: '900px 0px' });
  let timer = null;
  const resized = new ResizeObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(() => { for (const s of sheets.values()) if (s.near) s.draw(); }, 120);
  });
  resized.observe(scroller);

  const add = (sheet) => {
    sheets.set(sheet.el, sheet);
    seen.observe(sheet.el);
    return sheet.el;
  };

  return {
    pages: (file, from, to, box) => Array.from({ length: to - from + 1 }, (_, i) => add(new Sheet(file, from + i, box))),
    crops: (parts) => parts.map((p) => add(new Sheet(p.file, p.page, p.rect, 'crop'))),
    // The page you are reading: the last one that starts above the middle of the screen.
    current() {
      const box = scroller.getBoundingClientRect();
      const all = [...sheets.values()].filter((s) => s.kind === 'page');
      const at = all.findLast((s) => s.el.getBoundingClientRect().top < box.top + box.height / 2) || all[0];
      return at ? { file: at.file, page: at.number } : null;
    },
    redraw: () => { for (const s of sheets.values()) if (s.near) s.draw(); },
    // Give every page of a whole file the shape of its first page before anything is drawn,
    // so jumping to page 300 lands on page 300.
    // linksFor(page) says which pages carry links to other pages.
    async whole(file, linksFor = () => null) {
      const doc = await open(file);
      const v = (await doc.getPage(1)).getViewport({ scale: 1 });
      return Array.from({ length: doc.numPages }, (_, i) => {
        const sheet = new Sheet(file, i + 1, undefined, 'page', linksFor(i + 1, doc.numPages));
        sheet.shape(v.width, v.height);
        return add(sheet);
      });
    },
    destroy() {
      clearTimeout(timer);
      seen.disconnect();
      resized.disconnect();
      for (const s of sheets.values()) s.task?.cancel();
      sheets.clear();
    },
  };
}
