const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const UNSLOTH = 'https://huggingface.co/unsloth/Qwen3.5-4B-GGUF/resolve/main';
// The free model, the part that lets it see pages, and the one that matches questions to subtopics when it sets up a module.
const FILES = {
  model: { name: 'Qwen3.5-4B-Q4_K_M.gguf', size: 2740937888, sha256: '00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4', url: `${UNSLOTH}/Qwen3.5-4B-Q4_K_M.gguf` },
  pages: { name: 'mmproj-F16.gguf', size: 672423616, sha256: 'cd88edcf8d031894960bb0c9c5b9b7e1fea6ebee02b9f7ce925a00d12891f864', url: `${UNSLOTH}/mmproj-F16.gguf` },
  match: { name: 'Qwen3-Embedding-0.6B-Q8_0.gguf', size: 639150592, sha256: '06507c7b42688469c4e7298b0a1e16deff06caf291cf0a5b278c308249c3e439', url: 'https://huggingface.co/Qwen/Qwen3-Embedding-0.6B-GGUF/resolve/main/Qwen3-Embedding-0.6B-Q8_0.gguf' },
};
const SPARE = 1e9;
const STALL = 30000;
const WAITS = [1000, 3000, 8000, 15000, 30000];

const sizeOf = (file) => { try { const s = fs.statSync(file); return s.isFile() ? s.size : null; } catch { return null; } };
const fail = (why) => Object.assign(new Error(why), { why });
const onDisk = (e) => fail(e.code === 'ENOSPC' ? 'space' : 'other');

async function freeOn(dir) {
  while (!fs.existsSync(dir) && path.dirname(dir) !== dir) dir = path.dirname(dir);
  const { bavail, bsize } = await fs.promises.statfs(dir);
  return bavail * bsize;
}

const pause = (ms, signal) => new Promise((resolve) => {
  const done = () => { clearTimeout(timer); signal.removeEventListener('abort', done); resolve(); };
  const timer = setTimeout(done, ms);
  signal.addEventListener('abort', done);
  if (signal.aborted) done();
});

// Downloads the free model once and looks after it. A file only gets its real name when its checksum is right,
// so anything with that name and the right size is taken as good. Hashing it again at every launch would be too slow.
function createModel({ dir, fetch = globalThis.fetch, files = FILES, space = () => freeOn(dir), onChange = () => {}, stall = STALL, waits = WAITS }) {
  const jobs = new Map();
  const why = {};
  // Downloads and removals take turns, so two never touch the folder at once.
  let turn = Promise.resolve();
  let telling = Promise.resolve();
  let told = 0;

  const final = (part) => path.join(dir, files[part].name);
  const half = (part) => `${final(part)}.part`;
  const ready = (part) => sizeOf(final(part)) === files[part].size;
  const free = () => Promise.resolve().then(space).catch(() => null);

  const describe = (part) => {
    const { size } = files[part];
    const done = ready(part);
    return { size, got: done ? size : Math.min(sizeOf(half(part)) || 0, size), ready: done, busy: jobs.get(part)?.busy || false, why: why[part] || null };
  };
  // The parts are read at once, so a change of state is reported as it was, not as it is a moment later.
  const status = () => {
    const parts = Object.fromEntries(Object.keys(files).map((part) => [part, describe(part)]));
    return free().then((bytes) => ({ ...parts, free: bytes || 0 }));
  };
  // One after another, so an older picture never arrives after a newer one.
  const tell = () => {
    told = Date.now();
    const now = status();
    telling = telling.then(() => now).then((s) => { onChange(s); }).catch(() => {});
    return telling;
  };

  // Adds what is already on disk to the checksum, a piece at a time.
  async function hashFile(file, hash, signal) {
    for await (const chunk of fs.createReadStream(file, { highWaterMark: 1 << 20 })) {
      if (signal.aborted) throw fail('stopped');
      hash.update(chunk);
    }
  }

  async function download(part, job) {
    const { size, sha256, url } = files[part];
    const { signal } = job.stop;
    const file = half(part);
    const become = (busy) => { job.busy = busy; tell(); };

    if (signal.aborted) throw fail('stopped');
    if (ready(part)) return;
    fs.mkdirSync(dir, { recursive: true });
    let have = sizeOf(file) || 0;
    if (have > size) { fs.rmSync(file); have = 0; }
    if (have < size) {
      const bytes = await free();
      if (bytes !== null && bytes < size - have + SPARE) throw fail('space');
    }
    let hash = crypto.createHash('sha256');
    if (have) { become('checking'); await hashFile(file, hash, signal); }

    const restart = () => { fs.rmSync(file, { force: true }); have = 0; hash = crypto.createHash('sha256'); };
    let furthest = have;
    let tries = 0;
    if (have < size) become('downloading');
    while (have < size) {
      if (signal.aborted) throw fail('stopped');
      const attempt = new AbortController();
      const give = () => attempt.abort();
      signal.addEventListener('abort', give);
      let timer = null;
      const wait = () => { clearTimeout(timer); timer = setTimeout(give, stall); };
      let handle = null;
      try {
        wait();
        const res = await fetch(url, { headers: have ? { range: `bytes=${have}-` } : {}, signal: attempt.signal, cache: 'no-store' });
        if (res.status === 416) { restart(); throw new Error('range refused'); }
        if (res.status !== 200 && res.status !== 206) {
          if (res.status >= 500 || res.status === 408 || res.status === 429) throw new Error('server busy');
          throw fail('other');
        }
        // The server sent the whole file instead of the rest of it.
        if (res.status === 200 && have) restart();
        if (res.status === 206 && Number(/^bytes (\d+)-/.exec(res.headers.get('content-range'))?.[1]) !== have) { restart(); throw new Error('wrong range'); }
        handle = await fs.promises.open(file, have ? 'a' : 'w').catch((e) => { throw onDisk(e); });
        for await (const chunk of res.body) {
          clearTimeout(timer);
          if (signal.aborted) throw fail('stopped');
          if (have + chunk.length > size) { restart(); throw fail('broken'); }
          // Waiting for each write holds the download back to the speed of the disk.
          for (let at = 0; at < chunk.length;) at += (await handle.write(chunk, at).catch((e) => { throw onDisk(e); })).bytesWritten;
          hash.update(chunk);
          have += chunk.length;
          if (have > furthest) { furthest = have; tries = 0; }
          if (Date.now() - told >= 250) tell();
          wait();
        }
      } catch (e) {
        if (signal.aborted) throw fail('stopped');
        if (e.why) throw e;
      } finally {
        clearTimeout(timer);
        signal.removeEventListener('abort', give);
        attempt.abort();
        await handle?.close().catch((e) => { throw onDisk(e); });
      }
      if (have < size) {
        if (tries >= waits.length) throw fail('offline');
        await pause(waits[tries++], signal);
      }
    }

    become('checking');
    if (signal.aborted) throw fail('stopped');
    if (hash.digest('hex') !== sha256) { fs.rmSync(file, { force: true }); throw fail('broken'); }
    fs.renameSync(file, final(part));
  }

  function get(part) {
    const current = jobs.get(part);
    if (current && !current.stop.signal.aborted) return current.promise;
    why[part] = null;
    if (!current && ready(part)) return Promise.resolve({ ok: true });
    const job = { stop: new AbortController(), busy: 'waiting', promise: null };
    jobs.set(part, job);
    job.promise = turn.then(() => download(part, job)).then(() => ({ ok: true }), (e) => ({ ok: false, why: e.why || (e.code === 'ENOSPC' ? 'space' : 'other') }))
      .then(async (result) => {
        // A newer try has taken over, so this one has nothing left to report.
        if (jobs.get(part) === job) {
          jobs.delete(part);
          why[part] = result.why || null;
          await tell();
        }
        return result;
      });
    turn = job.promise;
    tell();
    return job.promise;
  }

  const stopAll = () => { for (const job of jobs.values()) job.stop.abort(); };

  return {
    status,
    get,
    pause: stopAll,
    path: (part) => (ready(part) ? final(part) : null),

    // Takes away only the files it made. Anything else in the folder stays.
    remove() {
      stopAll();
      const done = turn.then(async () => {
        let ok = true;
        for (const part of Object.keys(files)) {
          why[part] = null;
          for (const file of [final(part), half(part)]) {
            try { fs.rmSync(file, { force: true }); } catch { ok = false; }
          }
        }
        await tell();
        return ok ? { ok } : { ok, why: 'other' };
      });
      turn = done;
      return done;
    },
  };
}

module.exports = { createModel, FILES };
