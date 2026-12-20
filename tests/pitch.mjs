import assert from "node:assert/strict";
import { trackPitch, noteName } from "../src/features/recording/pitch.ts";
const tone = (hz) =>
  Float32Array.from(
    { length: 12000 },
    (_, i) => 0.4 * Math.sin((2 * Math.PI * i * hz) / 12000),
  );
for (const [hz, name] of [
  [110, "라"],
  [261.63, "도"],
  [369.99, "파♯"],
  [440, "라"],
  [783.99, "솔"],
]) {
  const notes = trackPitch(tone(hz), 12000);
  assert(
    notes.length && notes.every((n) => n !== null && noteName(n) === name),
  );
}
assert(trackPitch(tone(0), 12000).every((n) => n === null));
console.log("pitch ok");

import { trackTimbre } from "../src/features/recording/timbre.ts";
function sweep(change) {
  let phase = 0;
  const samples = Float32Array.from({ length: 24000 }, (_, i) => {
    phase += (2 * Math.PI * (180 + Math.min(i, 24000 - i) / 100)) / 12000;
    const gain = 0.2 + 0.1 * Math.sin(i / 3000);
    return (
      gain *
      (Math.sin(phase) +
        (change && i >= 12000 ? 1.2 : 0.12) * Math.sin(phase * 2))
    );
  });
  return trackTimbre(samples, 12000, trackPitch(samples, 12000));
}
const points = (flags) => flags.flatMap((flag, i) => (flag === 2 ? [i] : []));
assert.deepEqual(points(sweep(false)), []);
assert.deepEqual(points(sweep(true)), [25]);
assert.deepEqual(
  points(trackTimbre(tone(0), 12000, trackPitch(tone(0), 12000))),
  [],
);
function scale(change) {
  let phase = 0;
  const samples = Float32Array.from({ length: 48000 }, (_, i) => {
    phase +=
      (2 * Math.PI * [261.63, 293.66, 329.63, 349.23][Math.floor(i / 12000)]) /
      12000;
    return (
      0.25 *
      (Math.sin(phase) +
        (change && i >= 36000 ? 1.1 : 0.1) * Math.sin(phase * 2))
    );
  });
  return points(trackTimbre(samples, 12000, trackPitch(samples, 12000)));
}
assert.deepEqual(scale(false), []);
assert.deepEqual(scale(true), [75]);

// Four repeated sounds with matching attacks and changing vowel tails.
function repetitions({ pause = 3, change = false, dip = false } = {}) {
  const width = 12 + pause;
  let phase = 0;
  const samples = Float32Array.from({ length: 4 * width * 480 }, (_, i) => {
    const frame = Math.floor(i / 480);
    const part = frame % width;
    const n = Math.floor(frame / width);
    if (part >= 12) return 0;
    const hz = dip ? 261.63 : [261.63, 293.66, 329.63, 349.23][n];
    phase += (2 * Math.PI * hz) / 12000;
    const tail = part >= 9;
    const harmonic = tail
      ? 1.4
      : part < 2
        ? 0.85
        : change && n >= 2
          ? 1.1
          : 0.1;
    const gain = dip && part === 0 ? 0.018 : 0.22;
    return gain * (Math.sin(phase) + harmonic * Math.sin(2 * phase));
  });
  return points(trackTimbre(samples, 12000, trackPitch(samples, 12000)));
}
assert.deepEqual(repetitions(), []);
assert.deepEqual(repetitions({ change: true }), [30]);
assert.deepEqual(repetitions({ pause: 0 }), []);
assert.deepEqual(repetitions({ pause: 0, change: true }), [24]);
assert.deepEqual(repetitions({ pause: 0, dip: true }), []);
assert.deepEqual(repetitions({ pause: 0, dip: true, change: true }), [25]);
assert.deepEqual(repetitions({ pause: 18, change: true }), []);
console.log("timbre change points and repeated sounds ok");
