import { Inbox, MessagesSquare } from "lucide-react";
import type { StudioModel } from "../studio/useStudio";
export function TeacherClassroom({ model: m }: { model: StudioModel }) {
  const pending = m.rooms.reduce((n, r) => n + r.pending, 0);
  return (
    <>
      <button
        className="room-link"
        aria-pressed={m.aggregate && !m.waiting}
        disabled={!!m.edit}
        onClick={() => m.selectRoom("")}
      >
        <Inbox />
        전체 게시글
      </button>
      <button
        className="room-link"
        aria-pressed={m.waiting}
        disabled={!!m.edit}
        onClick={() => m.selectRoom("", true)}
      >
        <MessagesSquare />
        피드백 대기 <b>{pending}</b>
      </button>
    </>
  );
}
