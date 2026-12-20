import { AudioLines } from "lucide-react";
import type { StudioModel } from "../studio/useStudio";
export function StudentStudio({ model: m }: { model: StudioModel }) {
  return (
    <button
      className="room-link"
      aria-pressed={m.home}
      disabled={!!m.edit}
      onClick={() => m.selectRoom("")}
    >
      <AudioLines />내 연습실
    </button>
  );
}
