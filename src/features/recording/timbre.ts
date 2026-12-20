// Compare the same harmonics as the fundamental moves, independent of gain.
export function trackTimbre(
  samples: Float32Array,
  rate: number,
  notes: (number | null)[],
) {
  const length = Math.round(rate * 0.04);
  const flags = new Array<number>(notes.length).fill(0);
  if (samples.length < length || !notes.length) return flags;
  const window = Float64Array.from(
    { length },
    (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (length - 1)),
  );
  const hop = samples.length / notes.length;
  const profiles = new Array<number[] | undefined>(notes.length);
  for (const [index, note] of notes.entries()) {
    if (note === null) {
      continue;
    }
    const hz = 440 * 2 ** ((note - 69) / 12);
    const start = Math.max(
      0,
      Math.min(
        samples.length - length,
        Math.round((index + 0.5) * hop - length / 2),
      ),
    );
    const magnitudes = [];
    for (let h = 1; h <= 5; h++) {
      // Goertzel evaluation on a Hann-windowed frame.
      const k = 2 * Math.cos((2 * Math.PI * hz * h) / rate);
      let a = 0,
        b = 0;
      for (let i = 0; i < length; i++) {
        const value = samples[start + i] * window[i] + k * a - b;
        b = a;
        a = value;
      }
      magnitudes.push(Math.sqrt(Math.max(0, a * a + b * b - k * a * b)));
    }
    const norm = Math.hypot(...magnitudes);
    if (norm < length * 0.0005) {
      continue;
    }
    profiles[index] = magnitudes.map((x) => x / norm);
    flags[index] = 1;
  }

  // Require a consistent sound on both sides of a potential boundary.
  const width = Math.max(2, Math.round((rate * 0.16) / hop));
  const gap = Math.floor((rate * 0.08) / hop);
  function side(start: number, step: number) {
    const frames: number[][] = [];
    let skipped = 0;
    for (
      let i = start;
      i >= 0 && i < profiles.length && frames.length < width;
      i += step
    ) {
      const frame = profiles[i];
      if (frame) frames.push(frame);
      else if (frames.length || ++skipped > gap) break;
    }
    if (frames.length < 2) return;
    const sum = frames.reduce(
      (total, frame) => total.map((x, j) => x + frame[j]),
      [0, 0, 0, 0, 0],
    );
    const norm = Math.hypot(...sum);
    if (norm / frames.length < 0.98) return;
    return sum.map((x) => x / norm);
  }
  const strength = profiles.map((profile, i) => {
    if (!profile) return 0;
    const left = side(i - 1, -1),
      right = side(i, 1);
    if (!left || !right) return 0;
    const similarity = left.reduce((sum, x, j) => sum + x * right[j], 0);
    return similarity < 0.94 ? 1 - similarity : 0;
  });
  let last = -1;
  for (const [i, value] of strength.entries()) {
    if (!value) continue;
    if (last >= 0 && i - last < width) {
      if (value <= strength[last]) continue;
      flags[last] = 1;
    }
    flags[i] = 2;
    last = i;
  }
  return flags;
}
