// Small sounds, made here and not from files. Off until turned on in Settings.
let on = () => false;
let context = null;
export const useSounds = (isOn) => { on = isOn; };

const NOTES = { tick: [[660, 0]], untick: [[440, 0]], done: [[523, 0], [659, 0.08], [784, 0.16]], right: [[587, 0], [880, 0.09]], wrong: [[247, 0]] };

export function play(name) {
  if (!on()) return;
  context ||= new AudioContext();
  const now = context.currentTime;
  for (const [pitch, after] of NOTES[name]) {
    const tone = context.createOscillator();
    const level = context.createGain();
    tone.type = 'sine';
    tone.frequency.value = pitch;
    level.gain.setValueAtTime(0, now + after);
    level.gain.linearRampToValueAtTime(0.09, now + after + 0.008);
    level.gain.exponentialRampToValueAtTime(0.0001, now + after + 0.22);
    tone.connect(level).connect(context.destination);
    tone.start(now + after);
    tone.stop(now + after + 0.24);
  }
}
