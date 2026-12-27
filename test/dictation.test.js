import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { startDictation } = createRequire(import.meta.url)('../app/main/dictation.cjs');
const start = async (off, focused = true) => {
  const sent = [];
  const run = (_file, _args, done) => (off === null ? done(new Error('not set')) : done(null, off ? '0\n' : '1\n'));
  const ok = await startDictation({ menu: { sendActionToFirstResponder: (a) => sent.push(a) }, focused: () => focused, run, settle: 0 });
  return { ok, sent };
};

test('dictation starts unless it is switched off or the window has gone to the back', async () => {
  assert.deepEqual(await start(false), { ok: true, sent: ['startDictation:'] });
  assert.deepEqual(await start(null), { ok: true, sent: ['startDictation:'] });
  assert.deepEqual(await start(true), { ok: false, sent: [] });
  assert.deepEqual(await start(false, false), { ok: true, sent: [] });
});
