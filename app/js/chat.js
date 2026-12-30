import { readable } from './tutor.js';

// The conversations with the study assistant, one for each question or document, kept until you quit.
// `ask(prompt, turns, onText)` gives back { done, stop }, and done says { ok, why, who }. A chat carries on if you look at something else.
export function createChats(ask) {
  const chats = new Map();
  return (key) => {
    if (!chats.has(key)) chats.set(key, createChat(ask));
    return chats.get(key);
  };
}

function createChat(ask) {
  let running = null;
  let sending = null;
  const watchers = new Set();
  const chat = {
    turns: [], draft: '', scans: [], open: false, busy: false, problem: null, failed: null, who: null,

    // `about` finds the question, page or moment in a lecture. It is only sent when it changed since last time.
    send(prompt, asked, about) {
      if (!chat.busy) sending = send(prompt, asked, about);
      return sending;
    },
    stop: () => running?.stop(),
    clear() {
      if (chat.busy) return;
      Object.assign(chat, { turns: [], draft: '', scans: [], problem: null, failed: null });
      tell();
    },
    // Stops a reply that is on its way too, then forgets it all.
    async reset() { chat.stop(); await sending; chat.clear(); },
    watch(fn) { watchers.add(fn); return () => watchers.delete(fn); },
  };
  const tell = () => watchers.forEach((fn) => fn());

  async function send(prompt, { kind = 'ask', text = '', quote = '', scanned = false }, about) {
    const turn = { role: 'user', kind, text, quote, scanned };
    const reply = { role: 'model', text: '' };
    const { scans } = chat;
    Object.assign(chat, { busy: true, problem: null, failed: null, draft: '', scans: [] });
    chat.turns.push(turn, reply);
    tell();
    let result = { ok: false, why: 'stopped' };
    let stopped = false;
    running = { stop: () => { stopped = true; } };
    try {
      const now = await about({ kind, text });
      turn.label = now.label;
      if (now.id !== chat.turns.findLast((t) => t.about)?.about.id) turn.about = now;
      if (!stopped) {
        running = ask(prompt, chat.turns.slice(0, -1), (more) => { reply.text += more; tell(); });
        result = await running.done;
      }
    } catch {
      result = { ok: false, why: 'other' };
    }
    running = null;
    chat.busy = false;
    chat.who = reply.who = result.who;
    if (readable(reply.text)) reply.cut = result.ok ? null : result.why;
    else {
      // Nothing came back, so the message goes back in the box, ready to send again.
      chat.turns.splice(chat.turns.indexOf(turn), 2);
      chat.draft = text;
      if (scanned) chat.scans = scans;
      if (result.why !== 'stopped') Object.assign(chat, { problem: result.ok ? 'cut' : result.why, failed: { kind, text, quote, scanned } });
    }
    tell();
  }

  return chat;
}

// Joins the page to the part of the app that talks to whoever answers.
export function connect(noodle) {
  let next = 0;
  const waiting = new Map();
  noodle.onAiText((id, text) => waiting.get(id)?.(text));
  return (who, body, onText) => {
    const id = ++next;
    waiting.set(id, onText);
    return { done: noodle.aiAsk(id, who, body).then((result) => ({ ...result, who })).finally(() => waiting.delete(id)), stop: () => noodle.aiStop(id) };
  };
}
