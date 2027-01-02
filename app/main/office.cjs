// Turns PowerPoint and Word files into PDFs, so the rest of Noodle only ever meets PDFs. Each one is laid out as a web page
// and printed by a hidden window, in which no scripts run and nothing is fetched. The student's own file is only read.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { slidesPage } = require('./office/slides.cjs');
const { documentPage } = require('./office/document.cjs');

const SLIDES = /\.(?:pptx|ppsx|pptm|ppsm)$/i;
const TURNS = /\.(?:pptx|ppsx|pptm|ppsm|docx|docm)$/i;
const SLOW = 90000;

// The time of day goes in the PDF. Without it the same file always gives the same PDF, so it's only ever added once.
function timeless(pdf) {
  const text = pdf.toString('latin1').replace(/\/(CreationDate|ModDate) \(D:[^)]*\)/g, (all, key) => `/${key} (${'D:20000101000000Z'.slice(0, all.length - key.length - 4).padEnd(all.length - key.length - 4)})`);
  return Buffer.from(text, 'latin1');
}

// `print` takes the address of a page on disk and gives a PDF. lost is how many pictures couldn't be drawn.
function createOffice({ unzip, print }) {
  return async function toPdf(file) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'noodle-office-'));
    try {
      const copy = path.join(dir, 'file.zip');
      const parts = path.join(dir, 'parts');
      fs.copyFileSync(file, copy);
      fs.mkdirSync(parts);
      await unzip(copy, parts);
      const { html, lost } = (SLIDES.test(file) ? slidesPage : documentPage)(parts);
      const page = path.join(parts, 'noodle.html');
      fs.writeFileSync(page, html);
      return { pdf: timeless(Buffer.from(await print(page))), lost };
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  };
}

// The hidden window. One at a time, because a big deck takes a lot of memory.
function printer(BrowserWindow) {
  let last = Promise.resolve();
  const one = async (page) => {
    const win = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true, contextIsolation: true, nodeIntegration: false, partition: 'noodle-office' } });
    let timer;
    try {
      win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('That took too long.')), SLOW); });
      return await Promise.race([late, (async () => { await win.loadFile(page); return win.webContents.printToPDF({ preferCSSPageSize: true, printBackground: true }); })()]);
    } finally { clearTimeout(timer); win.destroy(); }
  };
  return (page) => { const now = last.then(() => one(page)); last = now.catch(() => {}); return now; };
}

module.exports = { createOffice, printer, TURNS, timeless };
