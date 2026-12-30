// How long a scan on the iPhone may take, and how long straightening a photo may.
const PHONE = 10 * 60 * 1000;
const PHOTO = 20000;
// How long the helper gets to put the scanner away and give the keyboard back.
const TIDY = 1500;
// The largest photo to take in, in bytes.
const LARGEST = 60 * 1024 * 1024;

// Gets handwritten pages into Noodle, with a small helper, native/scan.swift. It opens the scanner on the student's iPhone,
// or straightens a photo they pasted. Nothing is kept. `send(page, event)` tells the page { phone } once the iPhone was asked,
// { picture } for each page scanned, as a JPEG in base64, then { end: true, why } once, where why is null if all went well.
function createScanning({ bin, spawn, send, phoneTime = PHONE, photoTime = PHOTO, tidyTime = TIDY }) {
  let current = null;

  // Runs the helper once. onLine gets each line it prints, and done says why it failed, or null.
  function run(mode, time, onLine) {
    const child = spawn(bin, [mode], { stdio: ['pipe', 'pipe', 'ignore'] });
    let rest = '';
    let why = null;
    let over = false;
    let finish;
    const done = new Promise((resolve) => { finish = resolve; });
    const end = (reason) => {
      if (over) return;
      over = true;
      clearTimeout(timer);
      child.stdin.end();
      setTimeout(() => child.kill(), tidyTime).unref?.();
      finish(reason);
    };
    const timer = setTimeout(() => end('other'), time);
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      const lines = (rest + chunk).split('\n');
      rest = lines.pop();
      for (const line of lines) {
        let event;
        try { event = JSON.parse(line); } catch { continue; }
        if (over) return;
        if (event.error) why = event.error;
        else onLine(event);
      }
    });
    child.stdin.on('error', () => {});
    child.once('error', () => end('other'));
    // Close, not exit: its last lines can still be on their way when it exits.
    child.once('close', (code) => end(why || (code === 0 ? null : 'other')));
    return { child, done, stop: () => end('stopped') };
  }

  return {
    // One scan at a time. Asking again gives up on the one before.
    async phone(page) {
      if (!bin) return { ok: false, why: 'noscan' };
      current?.job.stop();
      let pages = 0;
      const now = { page };
      now.job = run('phone', phoneTime, (event) => {
        if (typeof event.phone === 'string') send(page, { phone: event.phone });
        if (typeof event.page === 'string') { pages += 1; send(page, { picture: event.page }); }
      });
      current = now;
      now.job.done.then((why) => {
        if (current === now) current = null;
        // The page knows when it stopped a scan, and may have begun another.
        if (why === 'stopped') return;
        // Whatever happened after a page arrived, the page is what was wanted.
        send(page, { end: true, why: pages ? null : why || 'cancelled' });
      });
      return { ok: true };
    },
    stop(page) { if (current?.page === page) current.job.stop(); },

    // A photo, straightened and cut down to the paper.
    async photo(bytes) {
      if (!bin) return { ok: false, why: 'noscan' };
      if (!(bytes instanceof Uint8Array) || !bytes.length || bytes.length > LARGEST) return { ok: false, why: 'unreadable' };
      let picture = null;
      const job = run('photo', photoTime, (event) => { if (typeof event.page === 'string') picture = event.page; });
      job.child.stdin.end(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
      const why = await job.done;
      return picture ? { ok: true, picture } : { ok: false, why: why || 'unreadable' };
    },
    close() { current?.job.stop(); },
  };
}

module.exports = { createScanning };
