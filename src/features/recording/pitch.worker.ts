import { trackPitch } from "./pitch";
import { trackTimbre } from "./timbre";
import type { Notes } from "../../services/pitch";
self.onmessage = ({
  data,
}: {
  data: { samples: Float32Array; rate: number; notes?: Notes };
}) => {
  const notes = data.notes ?? trackPitch(data.samples, data.rate);
  const flags = trackTimbre(data.samples, data.rate, notes);
  self.postMessage({ notes, flags });
};
