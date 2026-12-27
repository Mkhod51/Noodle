// Listens to the microphone and turns what is said into text, on this Mac. main/listening.cjs does the turning.

const RATE = 16000;
// Stops by itself when nothing has been said for this long.
const QUIET = 60000;
// If the main process never says it has ended.
const PATIENCE = 6000;

// Where spoken words go in what is already typed: at the cursor, with a space either side only where one is missing.
export function insert(before, said, after) {
  if (!said) return { text: before + after, end: before.length };
  const first = before && !/\s$/.test(before) && !/^[\s.,;:!?)]/.test(said) ? ' ' : '';
  const last = after && !/^\s/.test(after) ? ' ' : '';
  return { text: before + first + said + last + after, end: before.length + first.length + said.length };
}

// Pieces of speech arrive as guesses that change until each one is final.
export function createHeard() {
  let done = '';
  let guess = '';
  const join = (a, b) => (a && b ? `${a.trimEnd()} ${b.trimStart()}` : a || b);
  return {
    add({ text, final }) { if (final) { done = join(done, text.trim()); guess = ''; } else guess = text.trim(); },
    text: () => join(done, guess),
  };
}

// How tall to draw a loudness, from 0 to 1. Speech is quiet as numbers go, so small sounds are drawn larger.
export const height = (loud) => Math.min(1, Math.max(0, (20 * Math.log10(loud || 1e-5) + 55) / 40));

// One stretch of listening. onText(text) is everything heard so far, onLoud(0 to 1) follows the voice,
// onStop() says the microphone is off though words may still be coming, and onEnd(why) comes once, where why is null if nothing went wrong.
export function createListener(noodle) {
  let active = null;
  noodle.onListen((event) => active?.hear(event));

  return function listen({ onStart, onText, onLoud, onStop, onEnd }) {
    active?.cancel();
    const heard = createHeard();
    let stream = null;
    let context = null;
    let quiet = null;
    let ended = false;
    let stopping = false;
    let finished;
    const done = new Promise((resolve) => { finished = resolve; });

    const silence = () => {
      clearTimeout(quiet);
      stream?.getTracks().forEach((track) => track.stop());
      context?.close();
      stream = context = null;
    };
    const end = (why) => {
      if (ended) return;
      ended = true;
      silence();
      if (active === me) active = null;
      onEnd(why);
      finished();
    };
    const wait = () => { clearTimeout(quiet); quiet = setTimeout(() => me.stop(), QUIET); };

    const me = {
      hear(event) {
        if (event.end) end(event.why || (heard.text() ? null : 'quiet'));
        else { heard.add(event); if (!stopping) wait(); onText(heard.text()); }
      },
      // Turns the microphone off at once, and settles when the last words are in.
      stop() {
        if (!ended && !stopping) {
          stopping = true;
          silence();
          noodle.listenStop();
          onStop();
          setTimeout(() => end(null), PATIENCE);
        }
        return done;
      },
      // Turns it off and leaves the text as it is.
      cancel() { noodle.listenStop(); end(null); },
    };
    active = me;

    (async () => {
      const started = await noodle.listenStart();
      if (!started.ok) { end(started.why === 'stopped' ? null : started.why); return; }
      if (ended) { noodle.listenStop(); return; }
      if (stopping) return;
      const sound = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false } });
      if (ended || stopping) { sound.getTracks().forEach((track) => track.stop()); return; }
      stream = sound;
      context = new AudioContext({ sampleRate: RATE });
      const { audioWorklet } = context;
      await audioWorklet.addModule(new URL('./recorder.js', import.meta.url));
      if (ended || stopping) return;
      const recorder = new AudioWorkletNode(context, 'recorder', { numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' });
      recorder.port.onmessage = ({ data }) => {
        if (ended || stopping) return;
        noodle.listenSound(data.samples);
        onLoud(height(data.loud));
      };
      context.createMediaStreamSource(stream).connect(recorder);
      wait();
      onStart();
    })().catch((error) => {
      noodle.listenStop();
      end({ NotAllowedError: 'mic', NotFoundError: 'nomic', NotReadableError: 'nomic' }[error.name] || 'other');
    });
    return me;
  };
}
