import { WAVE_SAMPLE_RATE, WAVE_BARS } from "../../config";
// Retain only peaks and duration. Preview and validation share one decode per file.
const cache = new WeakMap<
  Blob,
  Promise<{ duration: number; peaks: number[] }>
>();
export function analyze(blob: Blob) {
  const existing = cache.get(blob);
  if (existing) return existing;
  const pending = decode(blob);
  cache.set(blob, pending);
  return pending;
}
async function decode(blob: Blob) {
  const buffer = await new OfflineAudioContext(
    1,
    1,
    WAVE_SAMPLE_RATE,
  ).decodeAudioData(await blob.arrayBuffer());
  const raw = buffer.getChannelData(0),
    step = Math.ceil(raw.length / WAVE_BARS);
  const peaks = Array.from({ length: WAVE_BARS }, (_, i) =>
    raw
      .subarray(i * step, (i + 1) * step)
      .reduce((peak, value) => Math.max(peak, Math.abs(value)), 0),
  );
  return { duration: buffer.duration, peaks };
}
