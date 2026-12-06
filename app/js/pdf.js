// Draws course PDFs. Two shapes: a run of pages you scroll through, and one cropped question.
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
  constructor(file, page, rect, kind = 'page') {
    Object.assign(this, { file, number: page, rect, kind, drawn: 0, task: null, near: false });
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
      this.el.querySelector('canvas')?.remove();
      this.el.prepend(canvas);
      this.el.classList.add('ready');
      if (this.kind === 'page') await this.text(scale, x, y);
    } catch (e) {
      if (e?.name === 'RenderingCancelledException') return;
      this.drawn = 0;
      this.el.classList.add('failed');
      this.el.textContent = e?.name === 'ResponseException' || e?.name === 'MissingPDFException' ? 'This file is missing from your course files.' : 'This page could not be shown.';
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
  }

  clear() {
    this.task?.cancel();
    this.task = null;
    this.drawn = 0;
    this.el.replaceChildren();
    this.el.classList.remove('ready');
  }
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
    redraw: () => { for (const s of sheets.values()) if (s.near) s.draw(); },
    // Give every page of a whole file the shape of its first page before anything is drawn,
    // so jumping to page 300 lands on page 300.
    async whole(file) {
      const doc = await open(file);
      const v = (await doc.getPage(1)).getViewport({ scale: 1 });
      return Array.from({ length: doc.numPages }, (_, i) => {
        const sheet = new Sheet(file, i + 1);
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
