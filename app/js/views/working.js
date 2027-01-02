import { h, icon, iconButton } from '../dom.js';
import { toHtml } from '../markdown.js';
import { byLine, photosIn, place } from '../scan.js';
import { readable } from '../tutor.js';
import { gb } from '../settings.js';
import { reveal } from '../widgets.js';
import { partRow } from './ask.js';

// Where the working for one question goes, typed, or scanned from paper and looked over. `kept` is { text, scans }, which stays
// while the screen is away, and changed() is called whenever there is more or less of it.
export function workingBox(tutor, name, kept, changed) {
  const box = h('textarea', { rows: '2', placeholder: 'Scan it, or type it here', 'aria-label': `Your working for ${name}`, spellcheck: 'false' });
  box.value = kept.text;
  let job = null;
  let state = null;
  let wantsSight = false;

  const pictures = h('div', { class: 'scan-pictures' });
  const said = h('p', { class: 'soft', role: 'status' });
  const shown = h('div', { class: 'written scan-text' });
  const scanRow = reveal(false, h('div', { class: 'scan' }, pictures, h('div', { class: 'scan-side' }, said, shown)));
  const problem = h('p', { class: 'soft', role: 'status' });
  const problemRow = reveal(false, problem);
  const sight = tutor.mac() && partRow(tutor, 'pages', { idle: () => '', get: (part) => `Let it read handwriting, ${gb(part.size)}` });
  const sightRow = sight && reveal(false, h('div', { class: 'ask-see' }, h('p', { class: 'soft' }, 'It needs one more download, once, before it can read your handwriting.'), sight));
  const button = h('button', { type: 'button', class: 'btn with-icon', onclick: () => (job ? job.cancel() : scan((it) => it.phone())) });

  function draw() {
    const reading = !!job;
    const scanned = kept.scans.length > 0 && !!box.value.trim();
    button.replaceChildren(icon(reading ? 'close' : 'scan'), reading ? 'Stop' : kept.text.trim() ? 'Scan another page' : 'Scan');
    button.disabled = !tutor.ready();
    if (reading || scanned) {
      pictures.hidden = !kept.scans.length;
      if (pictures.children.length !== kept.scans.length) pictures.replaceChildren(...kept.scans.map((p, i) => h('img', { src: `data:image/jpeg;base64,${p}`, alt: `Page ${i + 1} of your working` })));
      said.textContent = !reading ? 'Is this what you wrote? Fix anything misread in the box.'
        : { phone: 'Opening the scanner on your iPhone…', scanning: 'Point your iPhone at your page. It scans by itself, then tap Save.', reading: 'Reading your writing…' }[state];
      shown.innerHTML = scanned ? toHtml(byLine(reading ? readable(box.value, false) : box.value)) : '';
    }
    scanRow.show(reading || scanned);
    if (sight && wantsSight) { sight.draw(); if (tutor.mac().pages.ready) wantsSight = false; }
    sightRow?.show(wantsSight);
  }
  const put = (text) => { kept.text = box.value = text; draw(); changed(); };
  box.addEventListener('input', () => { kept.text = box.value; if (!box.value.trim() && !job) kept.scans = []; draw(); changed(); });

  function scan(start) {
    if (!tutor.ready()) return;
    if (tutor.who() === 'mac' && !tutor.mac()?.pages.ready) { wantsSight = true; draw(); return; }
    problemRow.show(false);
    tutor.wake();
    const before = box.value;
    let over = false;
    const mine = tutor.scan({
      onState(now) { state = now; draw(); },
      onPicture(picture) { kept.scans = [...kept.scans, picture]; draw(); },
      onText(text) { put(place(before, text, '').text); },
      onEnd(why) {
        over = true;
        job = null;
        if (!box.value.trim()) kept.scans = [];
        if (why) { problem.textContent = tutor.problem(why === 'other' ? 'scanning' : why); problemRow.show(true); }
        draw();
        changed();
      },
    });
    job = mine;
    start(mine);
    if (over) job = null;
    draw();
    changed();
  }
  const photos = (e, data) => {
    const list = photosIn(data);
    if (!list.length) return;
    e.preventDefault();
    scan((it) => it.photos(list));
  };
  const el = h('div', { class: 'working', onpaste: (e) => photos(e, e.clipboardData), ondrop: (e) => photos(e, e.dataTransfer), ondragover: (e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); } },
    sightRow, scanRow, box, problemRow, h('div', { class: 'working-row' }, button,
      iconButton('close', `Clear your working for ${name}`, () => { job?.cancel(); kept.scans = []; put(''); })));
  draw();
  const off = tutor.watch(draw);
  return { el, busy: () => !!job, destroy() { off(); job?.cancel(); } };
}
