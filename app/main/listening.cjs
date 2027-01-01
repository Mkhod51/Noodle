// How long the helper gets to finish the last few words once the microphone is off.
const LAST_WORDS = 4000;
// The most sound to hold for a helper that has fallen behind, in bytes. That is about ten seconds.
const BEHIND = 320000;

// Turns speech into text on this Mac. The page records the microphone and sends the sound here, and a small helper,
// native/listen.swift, hands it to Apple's own speech recognition. Nothing is kept and nothing leaves the Mac.
// `access` is the Mac's answer about the microphone: status() and ask(). `send(page, event)` tells the page
// { ready: true } once the helper can hear, { text, final } as words arrive, then { end: true, why } once, where why is null if all went well.
function createListening({ bin, spawn, access, send, lastWords = LAST_WORDS }) {
  let current = null;

  function finish(now, why = null) {
    if (now.ended) return;
    now.ended = true;
    clearTimeout(now.timer);
    if (current === now) current = null;
    now.child?.kill();
    send(now.page, { end: true, why });
  }

  function hear(now, line) {
    let event;
    try { event = JSON.parse(line); } catch { return; }
    if (event.error) finish(now, event.error);
    else if (event.ready) send(now.page, { ready: true });
    else if (typeof event.text === 'string') send(now.page, { text: event.text, final: !!event.final });
  }

  // Asks for the microphone the first time, which is when the Mac shows its question.
  async function start(page, hints) {
    if (!bin) return { ok: false, why: 'nolisten' };
    if (current) finish(current);
    const now = { page, ended: false, child: null, timer: null };
    current = now;
    let status = access.status();
    if (status === 'not-determined') status = (await access.ask()) ? 'granted' : 'denied';
    if (now.ended) return { ok: false, why: 'stopped' };
    if (status !== 'granted') { now.ended = true; current = null; return { ok: false, why: 'mic' }; }

    const cleanHints = Array.isArray(hints) ? hints.filter((h) => typeof h === 'string' && h.trim()).slice(0, 100) : [];
    const options = { stdio: ['pipe', 'pipe', 'ignore'] };
    if (cleanHints.length) options.env = { ...process.env, NOODLE_HINTS: JSON.stringify(cleanHints) };
    now.child = spawn(bin, [], options);
    let rest = '';
    now.child.stdout.setEncoding('utf8');
    now.child.stdout.on('data', (chunk) => {
      const lines = (rest + chunk).split('\n');
      rest = lines.pop();
      for (const line of lines) if (!now.ended) hear(now, line);
    });
    // Writing to a helper that has just gone is not worth more than the message that it went.
    now.child.stdin.on('error', () => {});
    now.child.once('error', () => finish(now, 'other'));
    // Close, not exit: its last words can still be on their way when it exits.
    now.child.once('close', (code) => finish(now, code === 0 || now.stopping ? null : 'other'));
    return { ok: true };
  }

  const mine = (page) => (current?.page === page && current.child && !current.ended ? current : null);

  return {
    start,
    sound(page, samples) {
      const now = mine(page);
      if (!(samples instanceof Int16Array)) return;
      if (now && !now.stopping && now.child.stdin.writableLength < BEHIND) now.child.stdin.write(Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength));
    },
    // No more sound. What was said last still arrives.
    stop(page) {
      const now = mine(page);
      if (!now || now.stopping) return;
      now.stopping = true;
      now.child.stdin.end();
      now.timer = setTimeout(() => finish(now), lastWords);
    },
    close() { if (current) finish(current); },
  };
}

module.exports = { createListening };
