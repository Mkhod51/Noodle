// Lets the free model do slow work, such as checking a module's quizzes, without keeping the student waiting. It does one
// thing at a time, so when the student asks it something, the slow work is put down and picked up again afterwards.
const SLOW = 'setup';

function createBackground(engine) {
  let asking = 0;
  let stopped = 0;
  let waiting = [];
  const quiet = () => (asking ? new Promise((resolve) => { waiting.push(resolve); }) : null);

  return {
    // The engine as the study assistant sees it.
    first: {
      ...engine,
      async ask(...args) {
        asking += 1;
        engine.stop(SLOW);
        try { return await engine.ask(...args); } finally {
          asking -= 1;
          if (!asking) { const now = waiting; waiting = []; now.forEach((go) => go()); }
        }
      },
    },
    async ask(body) {
      const mine = stopped;
      for (;;) {
        await quiet();
        if (mine !== stopped) return { ok: false, why: 'stopped' };
        let text = '';
        const got = await engine.ask(SLOW, body, (t) => { text += t; });
        // Put down for the student, not stopped by them.
        if (got.why === 'stopped' && mine === stopped) continue;
        return { ...got, text };
      }
    },
    stop() { stopped += 1; engine.stop(SLOW); const now = waiting; waiting = []; now.forEach((go) => go()); },
  };
}

module.exports = { createBackground };
