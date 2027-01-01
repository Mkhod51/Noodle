// Makes a PDF out of scanned pages, so they can be used like any other file. The pictures go in exactly as they came.
const LONG = 842;

// How big a JPEG is and how many colours it has, from its own header.
function jpeg(bytes) {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error('That is not a JPEG.');
  for (let at = 2; at + 9 < bytes.length;) {
    if (bytes[at] !== 0xff) break;
    const mark = bytes[at + 1];
    if (mark === 0xff) { at += 1; continue; }
    // The frame header. C4, C8 and CC are other things with numbers in the same range.
    if (mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark)) return { height: bytes.readUInt16BE(at + 5), width: bytes.readUInt16BE(at + 7), colours: bytes[at + 9] };
    at += 2 + bytes.readUInt16BE(at + 2);
  }
  throw new Error('That picture could not be read.');
}

// One page for each picture, with its longer side as long as A4's.
function makePdf(pictures) {
  const parts = [];
  const places = [];
  let size = 0;
  const put = (x) => { const b = Buffer.isBuffer(x) ? x : Buffer.from(x, 'latin1'); parts.push(b); size += b.length; };
  const object = (n, head, stream) => {
    places[n] = size;
    put(`${n} 0 obj\n${head}\n`);
    if (stream) { put('stream\n'); put(stream); put('\nendstream\n'); }
    put('endobj\n');
  };
  const pages = pictures.map((bytes) => ({ bytes, ...jpeg(bytes) }));
  put('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] >>`);
  pages.forEach(({ bytes, width, height, colours }, i) => {
    const n = 3 + i * 3;
    const [w, h] = [width, height].map((v) => Math.round(((v * LONG) / Math.max(width, height)) * 100) / 100);
    const draw = Buffer.from(`q ${w} 0 0 ${h} 0 0 cm /P Do Q`);
    object(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /P ${n + 1} 0 R >> >> /Contents ${n + 2} 0 R >>`);
    object(n + 1, `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /BitsPerComponent 8 /ColorSpace /${{ 1: 'DeviceGray', 4: 'DeviceCMYK' }[colours] || 'DeviceRGB'} /Filter /DCTDecode /Length ${bytes.length} >>`, bytes);
    object(n + 2, `<< /Length ${draw.length} >>`, draw);
  });
  const start = size;
  put(`xref\n0 ${places.length}\n0000000000 65535 f \n${places.slice(1).map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${places.length} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`);
  return Buffer.concat(parts);
}

module.exports = { makePdf };
