import test from 'node:test';
import assert from 'node:assert/strict';

// The sound thread's own globals, stood in for.
let Recorder;
globalThis.AudioWorkletProcessor = class {
  sent = [];
  port = { postMessage: (message) => this.sent.push(message) };
};
globalThis.registerProcessor = (_name, type) => { Recorder = type; };
await import('../app/js/recorder.js');

test('sound is handed over a tenth of a second at a time', () => {
  const r = new Recorder();
  r.process([[new Float32Array(2000).fill(0.5)]]);
  assert.deepEqual(r.sent.map((m) => [m.samples.length, !!m.flushed]), [[1600, false]]);
});

test('stopping hands over the last part, once', () => {
  const r = new Recorder();
  r.process([[new Float32Array(2000).fill(0.5)]]);
  r.port.onmessage({ data: 'flush' });
  r.port.onmessage({ data: 'flush' });
  assert.deepEqual(r.sent.slice(1).map((m) => [m.samples.length, m.flushed]), [[400, true], [0, true]]);
});
