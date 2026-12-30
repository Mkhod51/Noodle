import { insert } from './listen.js';

// Turns handwritten pages into text for the box. main/scanning.cjs gets the pictures, and whoever answers reads them.
// `read(picture, onText)` gives back { done, stop }, like a question, and done says { ok, why }.
export function createScanner(noodle, read) {
  let active = null;
  noodle.onScan((event) => active?.hear(event));

  // onState('phone' | 'scanning' | 'reading'), onPicture(picture) for each page, onText(everything read so far),
  // and onEnd(why) once, where why is null if nothing went wrong. Start it with phone() or photos(files).
  return function scan({ onState, onPicture, onText, onEnd }) {
    active?.cancel();
    const texts = [];
    const waiting = [];
    let reading = null;
    let arrived = false;
    let ended = false;

    const end = (why) => {
      if (ended) return;
      ended = true;
      if (active === me) active = null;
      onEnd(why);
    };
    const all = () => texts.map((t) => tidy(t)).filter(Boolean).join('\n\n');

    // One page after another, in the order they were scanned.
    async function next() {
      if (reading || ended) return;
      const picture = waiting.shift();
      if (!picture) { if (arrived) end(all() ? null : 'blank'); return; }
      onState('reading');
      const n = texts.push('') - 1;
      reading = read(picture, (more) => { if (!ended) { texts[n] += more; onText(all()); } });
      const result = await reading.done;
      reading = null;
      if (ended) return;
      // What was read of a page that stopped early is worth keeping, but not without saying so.
      if (!result.ok) { end(result.why); return; }
      next();
    }
    function take(picture) { waiting.push(picture); onPicture(picture); next(); }

    const me = {
      hear(event) {
        if (event.picture) take(event.picture);
        else if (event.phone !== undefined) onState('scanning');
        else if (event.end) {
          arrived = true;
          if (event.why) end(event.why === 'cancelled' ? null : event.why);
          else next();
        }
      },
      async phone() {
        active = me;
        onState('phone');
        const started = await noodle.scanPhone().catch(() => ({ ok: false, why: 'other' }));
        if (!started.ok) end(started.why);
      },
      async photos(files) {
        active = me;
        onState('reading');
        for (const file of files) {
          const result = await file.arrayBuffer().then((bytes) => noodle.scanPhoto(new Uint8Array(bytes))).catch(() => ({ ok: false, why: 'unreadable' }));
          if (ended) return;
          if (!result.ok) { end(result.why); return; }
          take(result.picture);
        }
        arrived = true;
        next();
      },
      cancel() {
        if (ended) return;
        noodle.scanStop();
        reading?.stop();
        end(null);
      },
    };
    return me;
  };
}

// What a reader sent, without the wrapping some add.
export function tidy(text) {
  return text.replace(/^\s*```\w*\n?/, '').replace(/\n?```\s*$/, '')
    .replace(/\\\(([\s\S]*?)\\\)/g, (_, m) => `$${m.trim()}$`).replace(/\\\[([\s\S]*?)\\\]/g, (_, m) => `$${m.trim()}$`)
    .replace(/\$\$\s*([\s\S]*?)\s*\$\$/g, (_, m) => `$${m.replace(/\s*\n\s*/g, ' ')}$`)
    .replace(/\n{3,}/g, '\n\n').trim();
}

// Working is written line by line, and markdown would run the lines together.
export const byLine = (text) => text.split('\n').map((line) => line.trim()).filter(Boolean).join('\n\n');

// Photos among what was pasted or dropped.
// Some apps put a picture of the words beside the words, and then the words are what was meant.
export function photosIn(data) {
  const photos = [...(data?.files || [])].filter((f) => f.type.startsWith('image/') || /\.(heic|heif|jpe?g|png)$/i.test(f.name));
  const words = data?.getData?.('text/plain') || '';
  return words.trim() && !photos.some((f) => words.includes(f.name)) ? [] : photos;
}

// Scanned text starts on a line of its own.
export const place = (before, said, after) => insert(before && !before.endsWith('\n') ? `${before}\n` : before, said, after && !after.startsWith('\n') ? `\n${after}` : after);
