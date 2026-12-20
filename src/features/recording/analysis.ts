import { WAVE_SAMPLE_RATE } from "../../config";

export async function analyze(blob: Blob) {
  const buffer = await new OfflineAudioContext(
    1,
    1,
    WAVE_SAMPLE_RATE,
  ).decodeAudioData(await blob.arrayBuffer());
  return { duration: buffer.duration };
}
