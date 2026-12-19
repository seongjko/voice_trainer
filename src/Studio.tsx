import Recovery from "./Recovery";
import { useState, useEffect } from "react";
import {
  CircleHelp,
  CalendarDays,
  Clock3,
  UserRound,
  ArrowLeftRight,
  GraduationCap,
  NotebookPen,
  PencilLine,
  Upload,
  LockKeyhole,
  MessageCircle,
  Users,
  CheckCheck,
  ChevronRight,
  LogOut,
  Mic,
  UserPlus,
  Trash2,
  RefreshCw,
  AudioLines,
} from "lucide-react";
import {
  db,
  rpc,
  act,
  message,
  type Post,
  type Member,
  type Room,
} from "./api";
import { Logo } from "./main";
import Editor, { Remote } from "./Audio";
function ReadStatus({ seen }: { seen: boolean }) {
  return (
    <span className={"read-status " + (seen ? "read" : "unread")}>
      {seen ? <CheckCheck /> : <Clock3 />}
      {seen ? "확인" : "미확인"}
    </span>
  );
}
const practiceDate = new Intl.DateTimeFormat("ko-KR", {
  month: "long",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});
function beginEditor() {
  requestAnimationFrame(() =>
    document.getElementById("detail")?.scrollIntoView({ block: "start" }),
  );
}
export default function Studio({
  me,
  initialCode,
  onMode,
}: {
  me: Member;
  initialCode: string;
  onMode: (profile: Member) => void;
}) {
  const [people, members] = useState<Member[]>([me]),
    [connections, pairs] = useState<Room[]>([]),
    [posts, list] = useState<Post[]>([]),
    [rid, select] = useState(""),
    [pid, open] = useState(""),
    [edit, write] = useState(""),
    [error, warn] = useState(""),
    [invite, show] = useState(false),
    [requests, setRequests] = useState<Pick<Room, "tutor" | "pupil">[]>([]),
    [choice, choose] = useState(""),
    [busy, wait] = useState(false),
    [initial, drop] = useState<File>();
  const inMode = (r: Pick<Room, "tutor" | "pupil">) =>
    (me.teacher ? r.tutor : r.pupil) === me.id;
  const rooms = connections.filter(inMode);
  const sharing = connections.filter((r) => r.pupil === me.id);
  const room = rooms.find((r) => r.id === rid) ??
    (me.teacher ? rooms[0] : undefined) ?? {
      id: me.id,
      tutor: me.id,
      pupil: me.id,
      accepted_at: "",
    };
  const home = room.id === me.id;
  const roots = posts.filter(
    (p) =>
      !p.parent &&
      (p.room === room.id ||
        (!home &&
          p.room === room.pupil &&
          Date.parse(p.created) >= Date.parse(room.accepted_at))) &&
      Date.parse(p.expires!) > Date.now(),
  );
  const current = roots.find((p) => p.id === pid);
  const thread = posts
    .filter((p) => p.parent === pid && (home || p.room === room.id))
    .reverse();
  const teachers = people.filter((p) => p.teacher && p.id !== me.id);
  const viewers = (p: Post) =>
    connections.filter(
      (r) =>
        r.pupil === p.room &&
        Date.parse(r.accepted_at) <= Date.parse(p.created),
    );
  const name = (id: string) => people.find((x) => x.id === id)?.nickname;
  const peer = (r: Room) => name(me.teacher ? r.pupil : r.tutor);
  const answered = new Set(
    posts
      .filter((p) => p.parent && p.author === me.id && p.room !== me.id)
      .map((p) => p.parent),
  );
  const unread = (p: Post) => !p.seen && p.author !== me.id;
  async function run(work: () => Promise<unknown>) {
    try {
      warn("");
      await work();
    } catch (e) {
      warn(message(e));
    }
  }
  async function refresh() {
    const [m, r, p, pending] = await Promise.all([
      db.from("members").select().order("nickname"),
      db.from("pairs").select().order("id"),
      db.from("posts").select().order("created", { ascending: false }),
      db.from("requests").select(),
    ]);
    if (m.error || r.error || p.error) throw m.error || r.error || p.error;
    if (pending.error) throw pending.error;
    setRequests(pending.data!.filter(inMode));
    if (
      me.canSwitch &&
      !m.data!.some((person) => person.id === me.id) &&
      !edit
    ) {
      onMode(await rpc("operator_profile"));
      return;
    }
    members(m.data!);
    pairs(r.data!);
    list(p.data!);
    select((old) =>
      r.data!.some((x) => inMode(x) && x.id === old)
        ? old
        : me.teacher
          ? r.data!.find(inMode)?.id || ""
          : "",
    );
  }
  function change(task: () => PromiseLike<{ error: unknown }>) {
    wait(true);
    void run(async () => {
      const result = await task();
      if (result.error) throw result.error;
      choose("");
      await refresh();
    }).finally(() => wait(false));
  }
  useEffect(() => {
    const load = () => {
      if (!document.hidden) void run(refresh);
    };
    load();
    const timer = setInterval(load, 30000);
    document.addEventListener("visibilitychange", load);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, []);
  useEffect(() => {
    write("");
    drop(undefined);
    open("");
  }, [room?.id]);
  useEffect(() => {
    if (!current && edit === "reply") write("");
  }, [current, edit]);
  useEffect(() => {
    if (!current) return;
    const items = [current, ...thread].filter(unread);
    if (items.length)
      void run(async () => {
        await Promise.all(items.map((p) => act(p.id, "seen")));
        await refresh();
      });
  }, [posts, pid]);
  function done(id?: string) {
    write("");
    drop(undefined);
    if (id) {
      open(id);
      void run(refresh);
    }
  }
  const notes = thread.filter((p) => p.room === me.id);
  const isFeedback = (p: Post) =>
    p.room !== me.id && (me.teacher ? p.author === me.id : p.author !== me.id);
  const feedback = thread.filter(isFeedback);
  const questions = thread.filter((p) => p.room !== me.id && !isFeedback(p));
  const asking = !home && !me.teacher;

  function removeButton(p: Post) {
    if (p.author !== me.id) return null;
    return (
      <button
        className="remove"
        aria-label={
          p.parent
            ? p.room === me.id
              ? "메모 삭제"
              : me.teacher
                ? "피드백 삭제"
                : "질문 삭제"
            : "녹음 삭제"
        }
        onClick={() => {
          if (
            confirm(
              p.parent
                ? "이 내용을 삭제할까요?"
                : "녹음과 아래의 메모, 질문, 피드백을 모두 삭제할까요?",
            )
          )
            void run(async () => {
              await act(p.id, "delete");
              await refresh();
            });
        }}
      >
        <Trash2 />
      </button>
    );
  }
  function detail(p: Post) {
    const privateOnly = p.room === me.id && (!!p.parent || !viewers(p).length);
    const autoTitle = /^보컬 연습 [0-9. /-]+$/.test(p.title);
    const when = practiceDate.format(new Date(p.created));
    return (
      <article key={p.id} className={p.parent ? "comment" : "recording"}>
        <div className="between heading">
          {p.parent ? (
            p.author === me.id ? (
              <div className="metadata">
                <span>
                  <CalendarDays />
                  {when}
                </span>
                {!privateOnly && <ReadStatus seen={p.seen} />}
              </div>
            ) : (
              <strong>{name(p.author)}</strong>
            )
          ) : (
            <h3>{autoTitle ? when : p.title}</h3>
          )}
          {removeButton(p)}
        </div>
        {(!p.parent || p.author !== me.id) && (
          <div className="metadata">
            {!p.parent && p.author !== me.id && (
              <span>
                <UserRound />
                {name(p.author)}
              </span>
            )}
            {(p.parent || !autoTitle) && (
              <span>
                <CalendarDays />
                {when}
              </span>
            )}
            {!p.parent &&
              (privateOnly ? (
                <span className="visibility">
                  <LockKeyhole />
                  나만 보기
                </span>
              ) : (
                <span className="visibility">
                  <Users />
                  공유 중
                </span>
              ))}
            {!privateOnly && p.author === me.id && <ReadStatus seen={p.seen} />}
          </div>
        )}
        {p.body && <p>{p.body}</p>}
        {p.path && (
          <>
            <Remote post={p} />
            <small className="retention">
              <Clock3 />
              보관 기간{" "}
              {Math.ceil((Date.parse(p.expires!) - Date.now()) / 86400000)}일
              남음
            </small>
          </>
        )}
      </article>
    );
  }
  function composer(post: Post) {
    return edit === "reply" ? (
      <Editor
        question={asking}
        personal={home}
        room={room.id}
        reply={post.id}
        done={done}
      />
    ) : (
      <button
        className="compose"
        aria-label={
          home ? "개인 메모 작성" : asking ? "질문 작성" : "피드백 작성"
        }
        onClick={() => write("reply")}
      >
        <PencilLine />
        {home
          ? "오늘의 연습 메모 남기기"
          : asking
            ? "선생님께 질문하기"
            : "피드백 남기기"}
        <Mic />
      </button>
    );
  }
  return (
    <>
      <header>
        <Logo />
        <div className="account">
          {me.canSwitch ? (
            <button
              className="identity mode-switch"
              disabled={!!edit || busy}
              aria-label={
                me.teacher ? "학생 모드로 전환" : "선생님 모드로 전환"
              }
              onClick={() => {
                wait(true);
                void run(async () => {
                  onMode(
                    await rpc("operator_profile", { as_teacher: !me.teacher }),
                  );
                }).finally(() => wait(false));
              }}
            >
              <span className="portrait" aria-hidden="true">
                {me.teacher ? <GraduationCap /> : <UserRound />}
              </span>
              <span className="mode-name">
                <strong>admin</strong>
                <small>{me.teacher ? "선생님 모드" : "학생 모드"}</small>
              </span>
              <ArrowLeftRight className="swap" />
            </button>
          ) : (
            <div className="identity">
              <span className="portrait" aria-hidden="true">
                {me.teacher ? <GraduationCap /> : <UserRound />}
              </span>
              <div>
                <strong title={me.nickname}>{me.nickname}</strong>
                <small>{me.teacher ? "선생님" : "수강생"}</small>
              </div>
            </div>
          )}
          <Recovery initial={initialCode} />
          <button
            aria-label="로그아웃"
            title="로그아웃"
            onClick={() =>
              run(async () => {
                const r = await db.auth.signOut({ scope: "local" });
                if (r.error) throw r.error;
              })
            }
          >
            <LogOut />
          </button>
        </div>
      </header>
      <main>
        <div className="between">
          <h2>{me.teacher ? "내 강의실" : "내 연습실"}</h2>
          <button
            className={me.teacher ? "request-icon" : "primary"}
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
              void run(refresh);
            }}
          >
            <UserPlus />
            {me.teacher
              ? requests.length > 0 && (
                  <span className="request-count">{requests.length}</span>
                )
              : "선생님 연결"}
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
        {invite && (
          <section className="panel">
            <div className="between">
              <h3>{me.teacher ? "받은 연결 요청" : "선생님 선택"}</h3>
              <button className="link" onClick={() => show(false)}>
                닫기
              </button>
            </div>
            {me.teacher ? (
              <>
                <p>
                  수락한 시점부터 수강생이 새로 저장하는 녹음을 볼 수 있어요.
                </p>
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
                  선생님이 수락하면 이후 저장하는 녹음과 메모가 자동으로
                  공유돼요. 이전 기록은 공개되지 않아요.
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
        {me.teacher && !rooms.length ? (
          <section className="panel no-pupils">
            <Users />
            <h3>아직 연결된 수강생이 없어요</h3>
            <p>
              {requests.length
                ? "오른쪽 위에서 연결 요청을 확인하세요."
                : "수강생이 연결을 요청하면 오른쪽 위에 알림이 표시돼요."}
            </p>
          </section>
        ) : (
          <div
            className={me.teacher ? "grid classroom" : "grid"}
            key={me.teacher ? "class" : room.id}
          >
            <aside className="panel">
              {!me.teacher && (
                <button
                  disabled={!!edit}
                  className={home ? "active" : ""}
                  onClick={() => select("")}
                >
                  내 녹음{" "}
                  {posts.some((p) => p.room === me.id && unread(p)) ? "●" : ""}
                </button>
              )}
              <div className="connections">
                <h3>
                  <Users />
                  {me.teacher ? "수강생" : "선생님"}{" "}
                  <span>{rooms.length}명</span>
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
                <div className="roster">
                  {rooms.map((r) => {
                    const pending = posts.filter(
                      (p) =>
                        !p.parent &&
                        p.author === r.pupil &&
                        (p.room === r.id ||
                          (p.room === r.pupil &&
                            Date.parse(p.created) >=
                              Date.parse(r.accepted_at))) &&
                        !answered.has(p.id),
                    ).length;
                    return (
                      <button
                        key={r.id}
                        aria-label={peer(r)}
                        aria-pressed={room.id === r.id}
                        disabled={!!edit}
                        onClick={() => select(r.id)}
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
              ) : (
                rooms.map((r) => (
                  <button
                    key={r.id}
                    disabled={!!edit}
                    aria-label={peer(r)}
                    className={r.id === rid ? "active" : ""}
                    onClick={() => select(r.id)}
                  >
                    {peer(r)}{" "}
                    {posts.some(
                      (p) =>
                        (p.room === r.id ||
                          (p.room === r.pupil && me.teacher)) &&
                        unread(p),
                    )
                      ? "●"
                      : ""}
                  </button>
                ))
              )}
              {!home && (
                <button
                  className="link"
                  disabled={busy || !!edit}
                  onClick={() =>
                    confirm(
                      "연결을 해제할까요? 개인 녹음은 유지되며 둘 사이의 피드백과 직접 공유한 파일은 삭제됩니다.",
                    ) &&
                    change(() => db.from("pairs").delete().eq("id", room.id))
                  }
                >
                  연결 해제
                </button>
              )}
            </aside>
            <section
              className="panel library"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (!me.teacher && !edit && e.dataTransfer.files[0]) {
                  drop(e.dataTransfer.files[0]);
                  beginEditor();
                  write("new");
                }
              }}
            >
              <div className="between">
                <h3>
                  {me.teacher
                    ? peer(room) + "의 연습"
                    : home
                      ? "나의 연습"
                      : peer(room)}{" "}
                  <span className="total">{roots.length}</span>
                </h3>
                <button
                  aria-label="새로고침"
                  className="link"
                  onClick={() => run(refresh)}
                >
                  <RefreshCw />
                </button>
              </div>
              {!me.teacher && (
                <div className="actions">
                  <button
                    className="primary"
                    disabled={!!edit}
                    onClick={() => {
                      drop(undefined);
                      write("new");
                      beginEditor();
                    }}
                  >
                    <Mic />
                    녹음
                  </button>
                  <button
                    disabled={!!edit}
                    onClick={() =>
                      document.getElementById("audio-picker")?.click()
                    }
                  >
                    <Upload />
                    파일 업로드
                  </button>
                  <input
                    hidden
                    id="audio-picker"
                    type="file"
                    accept="audio/*,.m4a,.webm,.mp4"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (file) {
                        drop(file);
                        write("new");
                        beginEditor();
                      }
                    }}
                  />
                </div>
              )}
              {home && sharing.length > 0 && (
                <small>
                  새 연습은{" "}
                  {sharing
                    .map((r) =>
                      r.tutor === me.instructor ? "어드민" : name(r.tutor),
                    )
                    .join(", ")}{" "}
                  선생님과 공유돼요.
                </small>
              )}
              {!roots.length && (
                <p>
                  {me.teacher
                    ? "아직 공유된 연습이 없어요."
                    : "첫 연습을 녹음해 보세요."}
                </p>
              )}
              {roots.map((p) => {
                const replies = posts.filter(
                  (x) => x.parent === p.id && (home || x.room === room.id),
                );
                const days = Math.ceil(
                  (Date.parse(p.expires!) - Date.now()) / 86400000,
                );
                const privateOnly = home && !viewers(p).length;
                const fresh = [p, ...replies].some(unread);
                const feedback = replies.filter(isFeedback).length;
                return (
                  <button
                    disabled={!!edit}
                    className={"item " + (p === current ? "active" : "")}
                    key={p.id}
                    onClick={() => {
                      open(p.id);
                      setTimeout(() =>
                        document
                          .getElementById("detail")
                          ?.scrollIntoView({ block: "nearest" }),
                      );
                    }}
                  >
                    <span className="track-icon">
                      <AudioLines />
                      {fresh && <i aria-label="새 소식" />}
                    </span>
                    <span className="track-info">
                      <b>
                        <time dateTime={p.created}>
                          {practiceDate.format(new Date(p.created))}
                        </time>
                      </b>
                      <span className="track-meta">
                        {me.teacher ? (
                          <span
                            className={
                              answered.has(p.id) ? "feedback" : "waiting"
                            }
                          >
                            {answered.has(p.id) ? (
                              <>
                                <CheckCheck />
                                피드백 완료
                              </>
                            ) : (
                              <>
                                <Clock3 />
                                피드백 대기
                              </>
                            )}
                          </span>
                        ) : privateOnly ? (
                          <span>
                            <LockKeyhole />
                            나만 보기
                          </span>
                        ) : (
                          <ReadStatus seen={p.seen} />
                        )}
                        {feedback > 0 && (
                          <span
                            className="feedback"
                            aria-label={`피드백 ${feedback}개`}
                          >
                            <MessageCircle />
                            {feedback}
                          </span>
                        )}
                      </span>
                    </span>
                    <span className={days <= 2 ? "expires soon" : "expires"}>
                      <svg viewBox="0 0 20 20" aria-hidden="true">
                        <circle cx="10" cy="10" r="8" stroke="#e4e9e5" />
                        <circle
                          cx="10"
                          cy="10"
                          r="8"
                          stroke="currentColor"
                          pathLength="14"
                          strokeDasharray={days + " 14"}
                        />
                      </svg>
                      {days}일 남음
                    </span>
                    <ChevronRight className="chevron" />
                  </button>
                );
              })}
            </section>
            {(!me.teacher || roots.length > 0) && (
              <section className="panel" key={room.id + "-detail"} id="detail">
                {edit === "new" ? (
                  <Editor
                    autoRecord={!initial}
                    personal={home}
                    initial={initial}
                    room={room.id}
                    done={done}
                  />
                ) : current ? (
                  <>
                    {detail(current)}
                    {home && (
                      <section className="journal">
                        <h4>
                          <NotebookPen />
                          개인 메모{" "}
                          <span>
                            <LockKeyhole />
                            나만 보기
                          </span>
                        </h4>
                        {notes.map(detail)}
                        {composer(current)}
                      </section>
                    )}
                    {(asking || questions.length > 0) && (
                      <section className="journal questions">
                        <h4>
                          <CircleHelp />
                          {me.teacher ? "학생 질문" : "내 질문"}
                        </h4>
                        {questions.map(detail)}
                        {asking && composer(current)}
                      </section>
                    )}
                    <section className="journal">
                      <h4>
                        <MessageCircle />
                        {me.teacher ? "피드백" : "선생님 피드백"}
                        {feedback.length > 0 && <em>{feedback.length}</em>}
                      </h4>
                      {feedback.map(detail)}
                      {!me.teacher && !feedback.length && (
                        <small>
                          {!home || viewers(current).length
                            ? "아직 받은 피드백이 없어요."
                            : "공유하지 않은 녹음이에요."}
                        </small>
                      )}
                      {me.teacher && composer(current)}
                    </section>
                  </>
                ) : (
                  <div className="empty">
                    <AudioLines />
                    <p>
                      녹음을 선택하면 여기에서
                      <br />
                      {me.teacher
                        ? "재생하고 피드백을 남길 수 있어요."
                        : home
                          ? "재생하고 개인 메모를 남길 수 있어요."
                          : "질문을 남기고 피드백을 확인할 수 있어요."}
                    </p>
                  </div>
                )}
              </section>
            )}
          </div>
        )}
      </main>
    </>
  );
}
