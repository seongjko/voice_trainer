import type { StudioModel } from "../studio/useStudio";
import { UserRound, Users } from "lucide-react";

export function TeacherClassroom({ model }: { model: StudioModel }) {
  const { rooms, peer, room, edit, selectRoom } = model;
  return (
    <div className="roster">
      {rooms.map((r) => {
        const pending = r.pending;
        return (
          <button
            key={r.id}
            aria-label={peer(r)}
            aria-pressed={room.id === r.id}
            disabled={!!edit}
            onClick={() => selectRoom(r.id)}
          >
            <span className="pupil-photo">
              <UserRound />
            </span>
            <span>
              {peer(r)}
              {pending > 0 && <small>피드백 대기 {pending}</small>}
            </span>
          </button>
        );
      })}
    </div>
  );
}
export function NoPupils({ model }: { model: StudioModel }) {
  const { requests } = model;
  return (
    <section className="panel no-pupils">
      <Users />
      <h3>아직 연결된 수강생이 없어요</h3>
      <p>
        {requests.length
          ? "오른쪽 위에서 연결 요청을 확인하세요."
          : "수강생이 연결을 요청하면 오른쪽 위에 알림이 표시돼요."}
      </p>
    </section>
  );
}
