// Runs on the browser's sound thread: hands over the microphone a tenth of a second at a time, as 16-bit samples,
// with how loud each piece was from 0 to 1.
const SIZE = 1600;

registerProcessor('recorder', class extends AudioWorkletProcessor {
  constructor() {
    super();
    this.samples = new Int16Array(SIZE);
    this.filled = 0;
    this.sum = 0;
  }

  process([[channel]]) {
    if (!channel) return true;
    for (const value of channel) {
      this.samples[this.filled++] = Math.max(-1, Math.min(1, value)) * 32767;
      this.sum += value * value;
      if (this.filled < SIZE) continue;
      const { samples } = this;
      this.port.postMessage({ samples, loud: Math.sqrt(this.sum / SIZE) }, [samples.buffer]);
      this.samples = new Int16Array(SIZE);
      this.filled = 0;
      this.sum = 0;
    }
    return true;
  }
});
