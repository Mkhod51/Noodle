// Listens to the microphone and turns what is said into text, on this Mac. main/listening.cjs does the turning.

const RATE = 16000;
// Stops by itself when nothing has been said for this long.
const QUIET = 60000;
// If the main process never says it has ended.
const PATIENCE = 6000;
// How long to wait for the audio worklet to flush its final partial chunk on stop.
const FLUSH_WAIT = 80;
// How long to wait for the speech helper's ready signal before showing the mic as active anyway.
const READY_WAIT = 1500;

// Common words that add noise rather than domain signal when biasing dictation.
const STOP = new Set([
  'the', 'and', 'for', 'that', 'with', 'this', 'from', 'have', 'are', 'was', 'were', 'been', 'will', 'would', 'could',
  'should', 'what', 'when', 'where', 'which', 'who', 'whom', 'whose', 'why', 'how', 'into', 'onto', 'upon', 'over',
  'under', 'about', 'above', 'below', 'between', 'through', 'during', 'before', 'after', 'each', 'every', 'some',
  'many', 'much', 'more', 'most', 'other', 'such', 'only', 'than', 'then', 'there', 'their', 'they', 'them', 'these',
  'those', 'here', 'just', 'also', 'very', 'using', 'used', 'find', 'show', 'give', 'given', 'let', 'suppose', 'assume',
  'prove', 'explain', 'define', 'calculate', 'compute', 'determine', 'consider', 'part', 'question', 'answer', 'sheet',
  'problem', 'lecture', 'notes', 'week', 'chapter', 'section', 'page', 'pages', 'example', 'exercise', 'solution',
]);

// LaTeX commands worth speaking as words (e.g. \lambda -> "lambda"), excluding formatting commands.
const LATEX_IGNORE = new Set([
  'frac', 'dfrac', 'tfrac', 'text', 'textbf', 'textit', 'mathrm', 'mathbf', 'mathbb', 'mathcal', 'mathit', 'left',
  'right', 'begin', 'end', 'quad', 'qquad', 'cdot', 'cdots', 'ldots', 'dots', 'times', 'div', 'pm', 'mp', 'leq', 'geq',
  'neq', 'approx', 'equiv', 'sim', 'to', 'rightarrow', 'leftarrow', 'Rightarrow', 'Leftarrow', 'iff', 'implies', 'in',
  'notin', 'subset', 'subseteq', 'cup', 'cap', 'setminus', 'emptyset', 'forall', 'exists', 'neg', 'land', 'lor',
  'sqrt', 'sum', 'prod', 'int', 'iint', 'lim', 'inf', 'sup', 'min', 'max', 'arg', 'log', 'ln', 'exp', 'sin', 'cos',
  'tan', 'sec', 'csc', 'cot', 'arcsin', 'arccos', 'arctan', 'det', 'dim', 'ker', 'hat', 'bar', 'tilde', 'vec', 'overline',
  'underline', 'displaystyle', 'limits', 'big', 'Big', 'bigg', 'Bigg', 'hline', 'newline', 'item', 'label', 'ref',
]);

// Pulls up to `limit` short domain terms (1-2 words) from course text to bias Apple's DictationTranscriber.
export function extractHints(sources, limit = 80) {
  const seen = new Set();
  const out = [];
  const add = (term) => {
    const clean = term.trim().replace(/\s+/g, ' ');
    if (clean.length < 3 || clean.length > 40) return;
    const key = clean.toLowerCase();
    if (seen.has(key) || STOP.has(key)) return;
    seen.add(key);
    out.push(clean);
  };

  for (const raw of sources || []) {
    if (typeof raw !== 'string' || !raw) continue;
    // Speakable LaTeX symbols like \lambda, \theta, \sigma, \nabla.
    for (const [, cmd] of raw.matchAll(/\\([A-Za-z]{3,})\b/g)) {
      if (!LATEX_IGNORE.has(cmd)) add(cmd.toLowerCase());
      if (out.length >= limit) return out;
    }
    const plain = raw
      .replace(/\\[A-Za-z]+/g, ' ')
      .replace(/[`$*_#{}[\]()<>|=+^~\\/]/g, ' ')
      .replace(/\s+/g, ' ');
    // Short 2-word capitalized / technical phrases (e.g. "Nash equilibrium", "Markov chain", "Bayes theorem").
    for (const [phrase] of plain.matchAll(/\b([A-Z][A-Za-z'-]{2,}\s+[A-Za-z'-]{3,})\b/g)) {
      const [first, second] = phrase.split(/\s+/);
      if (!STOP.has(first.toLowerCase()) && !STOP.has(second.toLowerCase())) add(phrase);
      if (out.length >= limit) return out;
    }
    // Individual domain words (4+ letters, or acronyms like "BFS", "DFS", "PCA", "EMV", "ISD").
    for (const [word] of plain.matchAll(/\b([A-Z]{2,6}|[A-Za-z][A-Za-z'-]{3,})\b/g)) {
      add(word);
      if (out.length >= limit) return out;
    }
  }
  return out;
}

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
  const join = (a, b) => {
    if (!a) return b;
    if (!b) return a;
    const left = a.trimEnd();
    const right = b.trimStart();
    if (/^[.,;:!?)\]}'’]/.test(right) || /[([{]$/.test(left)) return `${left}${right}`;
    return `${left} ${right}`;
  };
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

  return function listen({ hints, onStart, onText, onLoud, onStop, onEnd }) {
    active?.cancel();
    const heard = createHeard();
    let stream = null;
    let context = null;
    let recorder = null;
    let quiet = null;
    let readyTimer = null;
    let helperReady = false;
    let micReady = false;
    let startedUI = false;
    let ended = false;
    let stopping = false;
    let flushed = null;
    let finished;
    const done = new Promise((resolve) => { finished = resolve; });

    const maybeStart = () => {
      if (startedUI || ended || stopping || !micReady) return;
      startedUI = true;
      clearTimeout(readyTimer);
      wait();
      onStart();
    };
    const silence = () => {
      clearTimeout(quiet);
      clearTimeout(readyTimer);
      stream?.getTracks().forEach((track) => track.stop());
      context?.close();
      stream = context = recorder = null;
    };
    const end = (why) => {
      if (ended) return;
      ended = true;
      flushed?.();
      flushed = null;
      silence();
      if (active === me) active = null;
      onEnd(why);
      finished();
    };
    const wait = () => { clearTimeout(quiet); quiet = setTimeout(() => me.stop(), QUIET); };

    const me = {
      hear(event) {
        if (event.end) end(event.why || (heard.text() ? null : 'quiet'));
        else if (event.ready) { helperReady = true; maybeStart(); }
        else { heard.add(event); if (!stopping) wait(); onText(heard.text()); }
      },
      // Flushes the last partial audio buffer, turns the microphone off, and settles when the last words are in.
      stop() {
        if (!ended && !stopping) {
          stopping = true;
          onStop();
          const finishStop = () => {
            if (ended) return;
            silence();
            noodle.listenStop();
            setTimeout(() => end(null), PATIENCE);
          };
          if (recorder) {
            const timer = setTimeout(() => { flushed = null; finishStop(); }, FLUSH_WAIT);
            flushed = () => { clearTimeout(timer); flushed = null; finishStop(); };
            recorder.port.postMessage('flush');
          } else {
            finishStop();
          }
        }
        return done;
      },
      // Turns it off and leaves the text as it is.
      cancel() { noodle.listenStop(); end(null); },
    };
    active = me;

    (async () => {
      const started = await noodle.listenStart(hints);
      if (!started.ok) { end(started.why === 'stopped' ? null : started.why); return; }
      if (ended) { noodle.listenStop(); return; }
      if (stopping) return;
      const sound = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      if (ended || stopping) { sound.getTracks().forEach((track) => track.stop()); return; }
      stream = sound;
      context = new AudioContext({ sampleRate: RATE });
      const { audioWorklet } = context;
      await audioWorklet.addModule(new URL('./recorder.js', import.meta.url));
      if (ended || stopping) return;
      recorder = new AudioWorkletNode(context, 'recorder', { numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' });
      recorder.port.onmessage = ({ data }) => {
        if (ended) return;
        if (data.samples?.length) noodle.listenSound(data.samples);
        if (data.flushed) { flushed?.(); return; }
        if (stopping) return;
        onLoud(height(data.loud));
      };
      context.createMediaStreamSource(stream).connect(recorder);
      micReady = true;
      if (helperReady) maybeStart();
      else readyTimer = setTimeout(maybeStart, READY_WAIT);
    })().catch((error) => {
      noodle.listenStop();
      end({ NotAllowedError: 'mic', NotFoundError: 'nomic', NotReadableError: 'nomic' }[error.name] || 'other');
    });
    return me;
  };
}
