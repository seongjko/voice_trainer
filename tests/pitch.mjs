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
