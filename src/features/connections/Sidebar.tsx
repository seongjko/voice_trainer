import type { StudioModel } from "../studio/useStudio";
import { Users } from "lucide-react";
import { db } from "../../api";
import { PersonalRoom, StudentStudio } from "../student/StudentStudio";
import { TeacherClassroom } from "../teacher/TeacherClassroom";
export function Sidebar({ model }: { model: StudioModel }) {
  const { me, rooms, home, busy, edit, room, change } = model;
  return (
    <aside className="panel">
      {!me.teacher && <PersonalRoom model={model} />}{" "}
      <div className="connections">
        <h3>
          <Users />
          {me.teacher ? "수강생" : "선생님"} <span>{rooms.length}명</span>
        </h3>
        {!rooms.length && (
          <small>
            {me.teacher
              ? "요청을 수락하면 수강생이 표시돼요."
              : "지금은 나만 볼 수 있어요."}
          </small>
        )}
      </div>
      {me.teacher ? (
        <TeacherClassroom model={model} />
      ) : (
        <StudentStudio model={model} />
      )}{" "}
      {!home && (
        <button
          className="link"
          disabled={busy || !!edit}
          onClick={() =>
            confirm(
              "연결을 해제할까요? 개인 녹음은 유지되며 둘 사이의 피드백과 직접 공유한 파일은 삭제됩니다.",
            ) && change(() => db.from("pairs").delete().eq("id", room.id))
          }
        >
          연결 해제
        </button>
      )}
    </aside>
  );
}
