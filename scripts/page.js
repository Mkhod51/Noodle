// Shows a page of a course PDF with a ruler, to find the rect of a question.
//   npm run page -- "CS258/ps1.pdf" 2                      the whole page
//   npm run page -- "CS258/ps1.pdf" 2 60,120,540,260       only that rect, as the app will crop it
// Prints where the picture was saved, then every line of text with its left, top, right, bottom.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createCanvas } from '@napi-rs/canvas';
import { assets, openPdf } from './lib/assets.js';

const [file, number, crop] = process.argv.slice(2);
if (!assets || !file || !number) {
  console.error(assets ? 'Use: npm run page -- "CS258/ps1.pdf" 2 [left,top,right,bottom]' : 'No course files here. Set NOODLE_ASSETS to their folder.');
  process.exit(1);
}

const page = await (await (await openPdf(file)).promise).getPage(Number(number));
const { width, height } = page.getViewport({ scale: 1 });
const rect = crop ? crop.split(',').map(Number) : [0, 0, width, height];
const scale = 2;
const canvas = createCanvas(Math.ceil((rect[2] - rect[0]) * scale), Math.ceil((rect[3] - rect[1]) * scale));
await page.render({ canvas, viewport: page.getViewport({ scale, offsetX: -rect[0] * scale, offsetY: -rect[1] * scale }) }).promise;

if (!crop) {
  const pen = canvas.getContext('2d');
  pen.font = '15px sans-serif';
  pen.fillStyle = '#c33';
  pen.strokeStyle = '#c333';
  for (let y = 50; y < height; y += 50) { pen.beginPath(); pen.moveTo(0, y * scale); pen.lineTo(width * scale, y * scale); pen.stroke(); pen.fillText(String(y), 3, y * scale - 3); }
  for (let x = 50; x < width; x += 50) { pen.beginPath(); pen.moveTo(x * scale, 0); pen.lineTo(x * scale, height * scale); pen.stroke(); pen.fillText(String(x), x * scale + 3, 15); }
}
const out = path.join(os.tmpdir(), `noodle-${file.replace(/[^\w.]+/g, '-')}-${number}${crop ? '-crop' : ''}.png`);
fs.writeFileSync(out, canvas.toBuffer('image/png'));
console.log(`${out}\nPage ${number}, ${Math.round(width)} by ${Math.round(height)}\n`);

const lines = [];
for (const item of (await page.getTextContent()).items) {
  if (!item.str?.trim()) continue;
  const [, , , size, x, base] = item.transform;
  const [top, bottom] = [height - base - Math.abs(size), height - base + Math.abs(size) * 0.25];
  const line = lines.find((l) => base > l.base - 3 && base < l.base + 3 && x - l.right < 40);
  if (line) { line.right = Math.max(line.right, x + item.width); line.top = Math.min(line.top, top); line.bottom = Math.max(line.bottom, bottom); line.text += ` ${item.str}`; }
  else lines.push({ base, left: x, top, right: x + item.width, bottom, text: item.str });
}
for (const l of lines) console.log(`${[l.left, l.top, l.right, l.bottom].map(Math.round).join(',')}\t${l.text}`);
process.exit(0);
