import { PracticeMonth } from "./PracticeMonth";
import { useRef, useState } from "react";
import {
  LockKeyhole,
  Mic,
  Paperclip,
  RefreshCw,
  Unlink,
  ChevronLeft,
  ChevronRight,
  Inbox,
  Star,
} from "lucide-react";
import { db } from "../../api";
import { PAGE_SIZE } from "../../config";
import type { StudioModel } from "../studio/useStudio";
import { RecordingCard } from "./RecordingDetail";
import { Dialog } from "./Dialog";
import Editor from "./Editor";

const day = new Intl.DateTimeFormat("ko-KR", {
  month: "long",
  day: "numeric",
  weekday: "short",
});
function group(iso: string) {
  const date = new Date(iso),
    today = new Date(),
    yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  const prefix =
    date.toDateString() === today.toDateString()
      ? "오늘  "
      : date.toDateString() === yesterday.toDateString()
        ? "어제  "
        : "";
  return prefix + day.format(date);
}
export function RecordingList({ model: m }: { model: StudioModel }) {
  const { me, home, aggregate, room, peer, roots, total, page, edit } = m;
  const picker = useRef<HTMLInputElement>(null);
  const [dragging, drag] = useState(false);
  const title = home
    ? "내 연습실"
    : aggregate
      ? m.waiting
        ? "피드백 대기"
        : "내 강의실"
      : peer(room) +
        (!me.teacher && room.tutor !== me.instructor ? " 선생님" : "");
  const privacy = home
    ? m.starred
      ? "별표는 나에게만 보여요. 음성은 14일간 보관돼요."
      : "선택한 녹음만 선생님과 공유해요."
    : aggregate
      ? m.waiting
        ? "아직 답변하지 않은 수강생 녹음이에요."
        : "모든 수강생의 게시글을 모아 봐요."
      : "둘만 볼 수 있는 1:1 게시판";
  function create(file?: File) {
    if (me.teacher || edit) return;
    m.drop(file);
    m.setEdit("new");
  }
  const record = (
    <button
      className={m.current ? "record in-heading" : "record"}
      aria-label="녹음"
      onClick={() => create()}
      disabled={!!edit}
    >
      <Mic />
      <span>녹음</span>
    </button>
  );
  return (
    <section
      className={"feed" + (dragging ? " dragging" : "")}
      aria-label="녹음 게시판"
      onDragOver={(e) => {
        e.preventDefault();
        if (!me.teacher && !edit) drag(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) drag(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        drag(false);
        if (e.dataTransfer.files[0]) create(e.dataTransfer.files[0]);
      }}
    >
      <div className="feed-heading">
        <div>
          <h2>
            {title} {!home && <span aria-hidden="true">{total}</span>}
          </h2>
          <p>
            {aggregate ? <Inbox /> : <LockKeyhole />}
            {privacy}
          </p>
        </div>
        {!me.teacher && (
          <div className="actions">
            <button
              className="attach"
              aria-label="파일 업로드"
              title="파일 업로드"
              disabled={!!edit}
              onClick={() => picker.current?.click()}
            >
              <Paperclip />
              <span>파일 업로드</span>
            </button>
            <input
              type="file"
              hidden
              ref={picker}
              accept="audio/*,.mp4,.m4a,.webm"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) create(f);
                e.target.value = "";
              }}
            />
            {record}
          </div>
        )}
      </div>
      {!m.starred && (home || (me.teacher && !aggregate)) && (
        <PracticeMonth key={room.id} model={m} />
      )}
      <div className="feed-tools">
        {home ? (
          <div className="practice-tabs" role="group" aria-label="연습 목록">
            <button
              disabled={!!edit}
              aria-pressed={!m.starred}
              onClick={() => m.selectStars(false)}
            >
              연습 기록
            </button>
            <button
              disabled={!!edit}
              aria-pressed={m.starred}
              onClick={() => m.selectStars(true)}
            >
              <Star />
              잘된 연습
            </button>
          </div>
        ) : (
          <strong>
            {m.waiting ? "답변할 녹음" : aggregate ? "전체 게시글" : "게시글"}
          </strong>
        )}
        <span className="tool-spacer" />
        {!home && !aggregate && (
          <button
            className="unlink"
            disabled={m.busy || !!edit}
            onClick={() => {
              if (
                confirm(
                  "연결을 해제할까요? 이 게시판의 글과 답글은 삭제되고 개인 연습실의 원본은 유지돼요.",
                )
              )
                m.change(() => db.from("pairs").delete().eq("id", room.id));
            }}
          >
            <Unlink />
            연결 해제
          </button>
        )}
        <button
          className="icon"
          aria-label="새로고침"
          title="새로고침"
          onClick={() => m.run(m.refresh)}
        >
          <RefreshCw />
        </button>
      </div>
      {m.error && <p role="alert">{m.error}</p>}
      {!roots.length &&
        !m.error &&
        (m.loading ? (
          <div className="skeleton" role="status">
            녹음을 불러오는 중…
          </div>
        ) : (
          <div className="empty">
            {me.teacher ? (
              <Inbox />
            ) : (
              <img src="/studio.svg" alt="" width="192" />
            )}
            {m.starred ? (
              <>
                <h3>아직 별표를 표시한 연습이 없어요</h3>
                <p>다시 듣고 싶은 녹음에 별표를 눌러 보세요.</p>
              </>
            ) : (
              <>
                <h3>
                  {me.teacher
                    ? m.waiting
                      ? "모든 피드백을 마쳤어요"
                      : m.rooms.length
                        ? "아직 올라온 녹음이 없어요"
                        : "수강생의 연결 요청을 기다리고 있어요"
                    : home
                      ? "첫 연습을 녹음해 보세요"
                      : "첫 녹음을 올려 보세요"}
                </h3>
                <p>
                  {me.teacher
                    ? m.rooms.length
                      ? "새 연습이 올라오면 여기에 표시돼요."
                      : "오른쪽 위에서 요청을 확인할 수 있어요."
                    : home
                      ? "녹음 버튼을 누르거나 음성 파일을 첨부하세요."
                      : "이곳에서 녹음하고 선생님에게 질문을 남겨 보세요."}
                </p>
              </>
            )}
          </div>
        ))}
      {roots.map((post, i) => (
        <div key={post.id}>
          {(!i || group(post.posted) !== group(roots[i - 1].posted)) && (
            <h4 className="date-label">{group(post.posted)}</h4>
          )}
          <RecordingCard post={post} model={m} />
        </div>
      ))}
      {total > PAGE_SIZE && (
        <nav className="pagination" aria-label="녹음 페이지">
          <button
            disabled={!!edit || page === 0}
            onClick={() => m.navigate(page - 1)}
          >
            <ChevronLeft />
            이전
          </button>
          <small>
            {page + 1} / {Math.ceil(total / PAGE_SIZE)}
          </small>
          <button
            disabled={!!edit || (page + 1) * PAGE_SIZE >= total}
            onClick={() => m.navigate(page + 1)}
          >
            다음
            <ChevronRight />
          </button>
        </nav>
      )}
      <small className="mobile-policy">
        음성은 14일간 보관돼요. 필요한 파일은 미리 저장하세요.
      </small>
      {edit === "new" && (
        <Dialog close={() => m.done()} label="녹음 올리기">
          <Editor
            autoRecord={!m.initial}
            initial={m.initial}
            room={room.id}
            personal={home}
            done={m.done}
            destination={
              home ? "내 연습실 · 나만 보기" : title + " · 1:1 게시판"
            }
          />
        </Dialog>
      )}
    </section>
  );
}
