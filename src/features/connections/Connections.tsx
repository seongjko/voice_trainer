import type { StudioModel } from "../studio/useStudio";
import { UserPlus } from "lucide-react";
import { db } from "../../api";
export function Connections({ model }: { model: StudioModel }) {
  const {
    me,
    requests,
    invite,
    show,
    choose,
    name,
    busy,
    change,
    teachers,
    rooms,
    choice,
  } = model;
  return (
    <>
      <button
        disabled={!!model.edit}
        className={me.teacher ? "request-icon" : "connect"}
        aria-label={
          me.teacher
            ? "연결 요청" + (requests.length ? " " + requests.length : "")
            : undefined
        }
        title={me.teacher ? "연결 요청" : undefined}
        aria-expanded={invite}
        onClick={() => {
          show(!invite);
          choose("");
        }}
      >
        <UserPlus />
        {me.teacher
          ? requests.length > 0 && (
              <span className="request-count">{requests.length}</span>
            )
          : "선생님 연결"}
      </button>
      {invite && (
        <section className="panel contacts">
          <div className="between">
            <h3>{me.teacher ? "받은 연결 요청" : "선생님 선택"}</h3>
            <button className="link" onClick={() => show(false)}>
              닫기
            </button>
          </div>
          {me.teacher ? (
            <>
              <p>수락하면 수강생과 둘만의 게시판이 열려요.</p>
              {!requests.length && <small>받은 요청이 없습니다.</small>}
              {requests.map((r) => (
                <div className="between contact" key={r.pupil}>
                  <b>{name(r.pupil)}</b>
                  <div className="row">
                    <button
                      disabled={busy}
                      onClick={() =>
                        change(() =>
                          db
                            .from("requests")
                            .delete()
                            .eq("tutor", r.tutor)
                            .eq("pupil", r.pupil),
                        )
                      }
                    >
                      거절
                    </button>
                    <button
                      className="primary"
                      disabled={busy}
                      onClick={() =>
                        change(() =>
                          db.rpc("accept_student", { student: r.pupil }),
                        )
                      }
                    >
                      수락
                    </button>
                  </div>
                </div>
              ))}
            </>
          ) : (
            <>
              <p>
                선생님이 수락하면 둘만의 게시판이 열려요. 직접 공유한 녹음만
                선생님에게 보여요.
              </p>
              {me.canSwitch &&
                requests.some((r) => r.tutor === me.instructor) && (
                  <small>
                    상단 프로필을 눌러 선생님 모드로 바꾼 뒤 연결 요청에서
                    어드민 학생을 수락하세요.
                  </small>
                )}
              {!teachers.length && (
                <small>
                  아직 등록된 선생님이 없습니다. 먼저 혼자 연습해 보세요.
                </small>
              )}
              {teachers.map((t) => {
                const connected = rooms.some((r) => r.tutor === t.id),
                  pending = requests.some((r) => r.tutor === t.id);
                return (
                  <div className="between contact" key={t.id}>
                    <button
                      className={choice === t.id ? "active" : ""}
                      aria-pressed={choice === t.id}
                      disabled={connected || pending || busy}
                      onClick={() => choose(t.id)}
                    >
                      {t.id === me.instructor
                        ? t.nickname
                        : t.nickname + " 선생님"}
                    </button>
                    {connected ? (
                      <small>연결됨</small>
                    ) : pending ? (
                      <div className="row">
                        <small>수락 대기 중</small>
                        <button
                          disabled={busy}
                          onClick={() =>
                            change(() =>
                              db
                                .from("requests")
                                .delete()
                                .eq("pupil", me.id)
                                .eq("tutor", t.id),
                            )
                          }
                        >
                          요청 취소
                        </button>
                      </div>
                    ) : choice === t.id ? (
                      <button
                        className="primary"
                        disabled={busy}
                        onClick={() =>
                          change(() =>
                            db
                              .from("requests")
                              .insert({ tutor: t.id, pupil: me.id }),
                          )
                        }
                      >
                        연결하기
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </>
          )}
        </section>
      )}
    </>
  );
}
