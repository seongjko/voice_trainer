import { trackPitch } from "./pitch";
self.onmessage = ({
  data,
}: {
  data: { samples: Float32Array; rate: number };
}) => {
  self.postMessage(trackPitch(data.samples, data.rate));
};
