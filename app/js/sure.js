// The study assistant's calculator, for the free model. The sums in a reply are worked out while it is being written. At the first
// one that is wrong the right number goes in, and the model carries on from there, so you never see the wrong one.
import { figure, firstSlip } from './setup/mac/reckon.js';

// How much of a reply can be shown: not maths that isn't finished, nor a number that may be part of a sum.
export function settled(text) {
  const open = text.replace(/```[\s\S]*?(?:```|$)|`[^`\n]*`/g, (m) => ' '.repeat(m.length)).replace(/\$\$[\s\S]+?\$\$|\$[^$]+\$/g, (m) => ' '.repeat(m.length)).indexOf('$');
  const ready = open < 0 ? text : text.slice(0, open);
  return ready.length - ready.match(/(?:\d[\d.]*|[-−+×*/=≈]|\s)*$/)[0].trimStart().length;
}

const numbers = (text = '') => (text.match(/\d+(?:\.\d+)?/g) || []);

// `connected(who, body, onText)` gives back { done, stop }, and so does this.
export function sure(connected, most = 8) {
  return (who, body, onText) => {
    if (who !== 'mac') return connected(who, body, onText);
    // What was asked may have a wrong sum in it, and then the reply may quote it, in the student's own words or nearly.
    const given = body.messages.flatMap((m) => m.parts).map((p) => p.text || '').join('\n');
    const theirs = new Set(body.messages.filter((m) => m.role === 'user').flatMap((m) => numbers(m.parts.at(-1)?.text)));
    const quoted = (side) => { const n = numbers(side); return n.length > 0 && n.every((x) => theirs.has(x)); };
    let [text, shown, stopped, running] = ['', 0, false, null];
    const show = (to) => { if (to > shown) { onText(text.slice(shown, to)); shown = to; } };

    async function run() {
      for (let n = 0; ; n += 1) {
        const start = text;
        let slip = null;
        const look = (all) => {
          const to = all ? text.length : settled(text);
          if (n < most && /[=≈]/.test(text.slice(shown, to))) slip = firstSlip(text.slice(0, to), given, quoted);
          // One that was let through before is on the screen already.
          if (slip && slip.from < shown) slip = null;
          if (!slip) show(to);
        };
        running = connected(who, start ? { ...body, start } : body, (more) => {
          if (slip) return;
          text += more;
          look(false);
          if (slip) running.stop();
        });
        const result = await running.done;
        if (!slip) look(true);
        if (!slip || stopped) return result;
        text = text.slice(0, slip.from) + figure(slip.value, slip.left);
      }
    }
    return { done: run(), stop: () => { stopped = true; running.stop(); } };
  };
}
