import type { StudioModel } from "../studio/useStudio";
import { StudentStudio } from "../student/StudentStudio";
import { TeacherClassroom } from "../teacher/TeacherClassroom";
import { LockKeyhole, CalendarClock } from "lucide-react";

export function Sidebar({ model: m }: { model: StudioModel }) {
  return (
    <aside className={!m.me.teacher && !m.rooms.length ? "solo" : undefined}>
      <nav aria-label="게시판 선택">
        {m.me.teacher ? (
          <TeacherClassroom model={m} />
        ) : (
          <StudentStudio model={m} />
        )}
        <h4>
          <LockKeyhole />
          1:1 게시판
        </h4>
        {m.rooms.map((r, i) => (
          <button
            key={r.id}
            className="room-link"
            disabled={!!m.edit}
            aria-label={m.peer(r)}
            aria-pressed={m.room.id === r.id}
            onClick={() => m.selectRoom(r.id)}
          >
            <span className={"avatar tone" + (i % 4)}>
              {m.peer(r)?.slice(0, 1)}
            </span>
            <span>
              {m.peer(r)}
              {!m.me.teacher && r.tutor !== m.me.instructor ? " 선생님" : ""}
            </span>
            {m.unreadRooms.has(r.id) ? (
              <i className="dot" aria-label="새 소식" />
            ) : m.me.teacher && r.pending > 0 ? (
              <b>{r.pending}</b>
            ) : null}
          </button>
        ))}
        {!m.rooms.length && (
          <small>
            {m.me.teacher
              ? "연결된 수강생이 없어요."
              : "선생님과 연결하면 둘만의 게시판이 생겨요."}
          </small>
        )}
      </nav>
      <div className="policy">
        <CalendarClock />
        <span>
          음성은 14일간 보관돼요.
          <br />
          필요한 파일은 미리 저장하세요.
        </span>
      </div>
    </aside>
  );
}
