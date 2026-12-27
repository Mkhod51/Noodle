const COMPANIES = ['gemini', 'openai', 'claude'];

// Passes questions from Noodle's pages to whoever answers. `from` says which page is asking.
// Only the app's own page may ask a company. The card over a lecture can't, whatever it sends,
// because the university doesn't allow its recordings to be put into their products.
function createAsking({ engine, online, canRun, from }) {
  // Each page counts its own messages from 1, so the page is part of the name.
  const nameOf = (sender, id) => `${sender.id}:${id}`;
  const stop = (sender, id) => { engine.stop(nameOf(sender, id)); online.stop(nameOf(sender, id)); };

  async function ask(sender, id, who, body) {
    const onText = (text) => { if (!sender.isDestroyed()) sender.send('ai:text', id, text); };
    if (who !== 'mac' && (!COMPANIES.includes(who) || from(sender) !== 'page')) return { ok: false, why: 'other' };
    if (who === 'mac' && !canRun()) return { ok: false, why: 'engine' };
    // Leaving a lecture takes its card away, and the model would carry on answering nobody.
    const gone = () => stop(sender, id);
    sender.once('destroyed', gone);
    try {
      return await (who === 'mac' ? engine.ask(nameOf(sender, id), body, onText) : online.ask(who, nameOf(sender, id), body, onText));
    } finally {
      sender.off('destroyed', gone);
    }
  }

  return { ask, stop };
}

module.exports = { createAsking, COMPANIES };
