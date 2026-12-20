import type { StudioModel } from "../studio/useStudio";
import {
  CircleHelp,
  CalendarDays,
  Clock3,
  UserRound,
  NotebookPen,
  PencilLine,
  LockKeyhole,
  MessageCircle,
  Users,
  Mic,
  Trash2,
  AudioLines,
} from "lucide-react";
import { act } from "../../api";
import type { Post } from "../../types/studio";
import { DAY_MS } from "../../config";
import { practiceDate, ReadStatus } from "./ReadStatus";
import Editor from "./Editor";
import { Remote } from "./Player";

export function RecordingDetail({ model }: { model: StudioModel }) {
  const {
    me,
    room,
    edit,
    home,
    run,
    refresh,
    viewers,
    name,
    thread,
    done,
    setEdit,
    current,
    initial,
  } = model;
  const notes = thread.filter((post) => post.kind === "private_note");
  const questions = thread.filter((post) => post.kind === "question");
  const feedback = thread.filter((post) => post.kind === "feedback");
  const asking = !home && !me.teacher;

  function removeButton(p: Post) {
    if (p.author !== me.id) return null;
    return (
      <button
        className="remove"
        aria-label={
          {
            recording: "녹음 삭제",
            private_note: "메모 삭제",
            question: "질문 삭제",
            feedback: "피드백 삭제",
          }[p.kind]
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
    const privateOnly =
      p.kind === "private_note" || (p.room === me.id && !viewers(p).length);
    const autoTitle = p.automatic_title;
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
                {!privateOnly && <ReadStatus studio={model} post={p} detail />}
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
            {!privateOnly && p.author === me.id && (
              <ReadStatus studio={model} post={p} detail />
            )}
          </div>
        )}
        {p.body && <p>{p.body}</p>}
        {p.path && (
          <>
            <Remote post={p} />
            <small className="retention">
              <Clock3 />
              보관 기간{" "}
              {Math.ceil((Date.parse(p.expires!) - Date.now()) / DAY_MS)}일 남음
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
        onClick={() => setEdit("reply")}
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
  );
}
