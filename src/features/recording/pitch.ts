// YIN cumulative mean normalized difference. Sample only complete windows.
export function trackPitch(samples: Float32Array, rate: number) {
  const maxLag = Math.ceil(rate / 65);
  const minLag = Math.floor(rate / 1100);
  const size = maxLag * 2;
  const span = size + maxLag;
  const count = Math.min(1800, Math.ceil(samples.length / (rate * 0.04)));
  const difference = new Float64Array(maxLag + 1);
  function measure(start: number) {
    if (samples.length < span) return null;
    let energy = 0;
    for (let i = 0; i < size; i++) energy += samples[start + i] ** 2;
    if (energy / size < 0.000025) return null;
    let sum = 0;
    for (let lag = 1; lag <= maxLag; lag++) {
      let delta = 0;
      for (let i = start; i < start + size; i++)
        delta += (samples[i] - samples[i + lag]) ** 2;
      sum += delta;
      difference[lag] = sum ? (delta * lag) / sum : 1;
      if (lag <= minLag + 1) continue;
      const a = difference[lag - 2],
        b = difference[lag - 1],
        c = difference[lag];
      if (b < 0.15 && b < a && b <= c) {
        const period = lag - 1 + (a - c) / (2 * (a + c - 2 * b));
        return (
          Math.round(100 * (69 + 12 * Math.log2(rate / period / 440))) / 100
        );
      }
    }
    return null;
  }
  const notes = Array.from({ length: count }, (_, i) =>
    measure(
      Math.max(
        0,
        Math.min(
          samples.length - span,
          Math.round(((i + 0.5) * samples.length) / count - span / 2),
        ),
      ),
    ),
  );
  // Ignore isolated detections between breaths or at note boundaries.
  return notes.map((note, i) =>
    note !== null &&
    [notes[i - 1], notes[i + 1]].some(
      (n) => n != null && Math.abs(note - n) < 2,
    )
      ? note
      : null,
  );
}

export function noteName(value: number) {
  return [
    "도",
    "도♯",
    "레",
    "레♯",
    "미",
    "파",
    "파♯",
    "솔",
    "솔♯",
    "라",
    "라♯",
    "시",
  ][Math.round(value) % 12];
}
