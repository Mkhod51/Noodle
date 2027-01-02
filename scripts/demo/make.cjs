// Draws the made-up modules in content.js as PDFs and writes them, with some made-up progress, to a folder.
//   npm run demo            makes the folder and opens Noodle with it
// It runs in Electron because Chromium turns the pages into PDFs.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const [out] = process.argv.slice(-1);
const root = path.join(__dirname, '..', '..');
app.setPath('userData', path.join(out, '.making'));

const CSS = `*{box-sizing:border-box}body{margin:0;font:15px/1.6 Georgia,'Liberation Serif',serif;color:#1c1c1c}
.page{width:595pt;height:842pt;padding:54pt 58pt;break-after:page;overflow:hidden;position:relative}
.top{font:12px Helvetica,Arial,sans-serif;color:#666;display:flex;justify-content:space-between;margin-bottom:26pt}
h1{font:700 27px/1.2 Helvetica,Arial,sans-serif;margin:0 0 14pt}p{margin:0 0 11pt}.f{margin:16pt 0;font-size:19px}
svg{width:100%;margin:10pt 0;font-family:Helvetica,Arial,sans-serif}.key{margin-top:14pt;padding:11pt 14pt;border-left:3px solid #1d4e89;background:#eef3f8}
.q{margin:0 0 26pt;padding:4pt 0;display:flex;gap:12pt}.q>b{white-space:nowrap;font-family:Helvetica,Arial,sans-serif}`;

const iso = (days) => { const d = new Date(); d.setDate(d.getDate() + days); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-'); };
const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };

app.whenReady().then(async () => {
  const { MODULES, DIAGRAMS } = await import(pathToFileURL(path.join(__dirname, 'content.js')));
  const { default: katex } = await import('katex');
  const maths = (text) => text.replace(/\$\$?([^$]+)\$\$?/g, (_, t) => katex.renderToString(t, { output: 'html' }));
  const css = pathToFileURL(path.join(root, 'node_modules/katex/dist/katex.min.css'));
  const win = new BrowserWindow({ show: false, width: 794, height: 1123 });
  const pages = path.join(out, '.making', 'page.html');

  async function pdf(file, body) {
    write(pages, `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="${css}"><style>${CSS}</style>${body}`);
    await win.loadFile(pages);
    await win.webContents.executeJavaScript('document.fonts.ready.then(() => 1)');
    // Where each question landed, in points from the top left of its page.
    const boxes = await win.webContents.executeJavaScript(`[...document.querySelectorAll('.q')].map((q) => { const p = q.closest('.page').getBoundingClientRect(), b = q.getBoundingClientRect(), k = 0.75; return [b.left - p.left - 4, b.top - p.top - 2, b.right - p.left + 4, b.bottom - p.top + 2].map((n) => Math.round(n * k)); })`);
    write(file, await win.webContents.printToPDF({ pageSize: { width: 595 / 72, height: 842 / 72 }, margins: { top: 0, bottom: 0, left: 0, right: 0 }, printBackground: true }));
    return boxes;
  }

  const assets = path.join(out, 'assets');
  for (const [order, mod] of MODULES.entries()) {
    const dir = path.join(assets, mod.code);
    const notes = [];
    const sheets = [];
    const topics = [];
    for (const [t, [name, subs]] of mod.topics.entries()) {
      const tid = `t${String(t + 1).padStart(2, '0')}`;
      const top = (left) => `<div class="top"><span>${mod.code} ${mod.name}</span><span>${left}</span></div>`;
      const noteFile = `${mod.code}/Lecture notes/Week ${t + 1}.pdf`;
      const sheetFile = `${mod.code}/Problem sheets/Sheet ${t + 1}.pdf`;
      await pdf(path.join(assets, noteFile), subs.map((s, i) => `<div class="page">${top(`Week ${t + 1}, page ${i + 1}`)}<h1>${s.name}</h1><p>${s.text[0]}</p>${s.formula ? `<div class="f">${katex.renderToString(s.formula, { displayMode: true, output: 'html' })}</div>` : ''}<svg viewBox="0 0 620 205">${DIAGRAMS[s.diagram]}</svg><p>${s.text[1]}</p><div class="key"><b>Key idea.</b> ${s.key}</div></div>`).join(''));
      const questions = subs.flatMap((s, i) => s.questions.map((q) => ({ i, q })));
      const boxes = await pdf(path.join(assets, sheetFile), `<div class="page">${top(`Problem sheet ${t + 1}`)}<h1>${name}</h1>${questions.map(({ q }, n) => `<div class="q"><b>${n + 1}.</b><div>${maths(q[0])}</div></div>`).join('')}</div>`);
      topics.push({ id: tid, name, subtopics: subs.map((s, i) => {
        const id = `${tid}-${String(i + 1).padStart(2, '0')}`;
        write(path.join(dir, 'quiz', `${id}.md`), s.quiz.map(([ask, right, a, b, why], n) => { const list = [`- ${a}`, `- ${b}`]; list.splice((i + n) % 3, 0, `+ ${right}`); return `? ${ask}\n${list.join('\n')}\n= ${why}`; }).join('\n\n') + '\n');
        return { id, name: s.name, goal: s.key, notes: [{ file: noteFile, pages: [i + 1, i + 1] }], textbook: [], questions: questions.flatMap((x, n) => {
          if (x.i !== i) return [];
          const qid = `S${t + 1}.${n + 1}`;
          write(path.join(dir, 'questions', `${qid}.md`), `# Question\n\n${x.q[0]}\n\n# Answer\n\n${x.q[1]}\n`);
          return [{ id: qid, source: `Sheet ${t + 1}, question ${n + 1}`, question: [{ file: sheetFile, page: 1, rect: boxes[n] }] }];
        }) };
      }) });
      notes.push({ name: `Week ${t + 1}`, file: noteFile });
      sheets.push({ name: `Sheet ${t + 1}`, file: sheetFile });
    }
    // Past papers: each question's parts go with the subtopics they are on, counted through the whole module from 1.
    const papers = [];
    const every = topics.flatMap((t) => t.subtopics);
    for (const [k, paper] of (mod.papers || []).entries()) {
      const file = `${mod.code}/Past papers/${paper.name}.pdf`;
      const top = `<div class="top"><span>${mod.code} ${mod.name}</span><span>${paper.name}</span></div>`;
      const boxes = await pdf(path.join(assets, file), `<div class="page">${top}<h1>${mod.name}</h1><p>Time allowed: ${paper.time}.</p><p>Answer ${paper.answer} questions. Each question is worth the same.</p><p>Read each question carefully, and show your working.</p></div>`
        + paper.questions.map((parts, n) => `<div class="page">${top}${parts.map(([, ask, of], i) => `<div class="q"><b>${i ? '' : `${n + 1}.`} (${'abc'[i]})</b><div>${maths(ask)} <b>[${of} marks]</b></div></div>`).join('')}</div>`).join(''));
      paper.questions.forEach((parts, n) => parts.forEach(([at, ask, of, answer], i) => {
        const qid = `P${k + 1}.${n + 1}${'abc'[i]}`;
        write(path.join(dir, 'questions', `${qid}.md`), `# Question\n\n${ask} [${of} marks]\n\n# Answer\n\n${answer}\n`);
        every[at - 1].questions.push({ id: qid, source: `${paper.name}, question ${n + 1}(${'abc'[i]}), ${of} marks`, question: [{ file, page: n + 2, rect: boxes.shift() }] });
      }));
      papers.push({ name: paper.name, file });
    }
    write(path.join(dir, 'module.json'), JSON.stringify({ id: mod.code.toLowerCase(), code: mod.code, name: mod.name, position: order, exam: { date: iso(mod.days) }, topics, files: [{ name: 'Problem sheets', files: sheets }, { name: 'Lecture notes', files: notes }, ...(papers.length ? [{ name: 'Past papers', files: papers }] : [])] }, null, 2));
  }

  // A few months of made-up studying, so nothing on screen is empty. The same every time.
  const data = { done: {}, answered: {}, confidence: {}, labels: { 'phy101/S2.2': 'shaky' }, exams: {}, activity: {} };
  const seen = (id, sub, level, answers) => { data.done[`${id}/${sub}`] = true; data.confidence[`${id}/${sub}`] = level; for (const a of answers) data.answered[`${id}/${a}`] = true; };
  seen('phy101', 't01-01', 4, ['S1.1']); seen('phy101', 't01-02', 4, ['S1.2', 'S1.3']); seen('phy101', 't01-03', 3, ['S1.4']); seen('phy101', 't02-01', 4, ['S2.1']);
  data.confidence['phy101/t02-02'] = 2;
  seen('bio120', 't01-01', 4, ['S1.1']); seen('bio120', 't01-02', 3, ['S1.2']); seen('bio120', 't01-03', 2, []);
  seen('eco105', 't01-01', 4, ['S1.1']);
  seen('psy110', 't01-01', 3, ['S1.1']); seen('psy110', 't01-02', 4, ['S1.2']);
  let n = 7;
  for (let back = 140; back >= 0; back -= 1) {
    n = (n * 1103515245 + 12345) % 2147483648;
    const busy = back < 6 || (n >> 8) % 10 < 4 + (140 - back) / 35;
    const many = back === 0 ? 3 : 1 + ((n >> 12) % (back < 60 ? 9 : 5));
    if (busy) data.activity[iso(-back)] = Array.from({ length: many }, (_, i) => `${i % 3 ? 'q' : 'sub'}:demo/${back}-${i}`);
  }
  data.places = { all: {}, last: { mod: 'phy101', sub: 't02-02' } };
  data.recent = [{ mod: 'phy101', sub: 't02-02' }, { mod: 'bio120', sub: 't01-03' }, { mod: 'psy110', sub: 't01-02' }, { mod: 'eco105', sub: 't01-01' }];
  data.pins = [{ mod: 'phy101', sub: 't02-03' }, { mod: 'bio120', sub: 't02-03' }];
  write(path.join(out, 'progress.json'), JSON.stringify(data));
  win.destroy();
  fs.rmSync(path.join(out, '.making'), { recursive: true, force: true });
  app.exit(0);
}).catch((e) => { console.error(e); app.exit(1); });
app.on('window-all-closed', () => {});
