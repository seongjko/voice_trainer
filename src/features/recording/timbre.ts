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
  const history: number[][] = [];
  const limit = Math.max(1, Math.round((rate * 0.32) / hop));
  for (const [index, note] of notes.entries()) {
    if (note === null) {
      history.length = 0;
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
      history.length = 0;
      continue;
    }
    const profile = magnitudes.map((x) => x / norm);
    if (history.length) {
      const similarity =
        history.reduce(
          (sum, prev) =>
            sum + prev.reduce((dot, x, i) => dot + x * profile[i], 0),
          0,
        ) / history.length;
      // Heuristic for a local change in harmonic balance, not a vocal grade.
      flags[index] = similarity >= 0.94 ? 1 : 2;
    }
    history.push(profile);
    if (history.length > limit) history.shift();
  }
  return flags;
}

export function stablePercent(flags: number[]) {
  const measured = flags.filter((flag) => flag === 1 || flag === 2);
  if (measured.length < 5) return null;
  return Math.round(
    (measured.filter((flag) => flag === 1).length * 100) / measured.length,
  );
}
