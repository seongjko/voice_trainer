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
console.log("timbre change points ok");
