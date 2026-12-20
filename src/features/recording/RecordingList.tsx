import type { StudioModel } from "../studio/useStudio";
import {
  Clock3,
  Upload,
  LockKeyhole,
  MessageCircle,
  CheckCheck,
  ChevronRight,
  Mic,
  RefreshCw,
  AudioLines,
} from "lucide-react";
import { DAY_MS, PAGE_SIZE, RETENTION_DAYS } from "../../config";
import { practiceDate, ReadStatus } from "./ReadStatus";
function beginEditor() {
  requestAnimationFrame(() =>
    document.getElementById("detail")?.scrollIntoView({ block: "start" }),
  );
}

export function RecordingList({ model }: { model: StudioModel }) {
  const {
    me,
    edit,
    drop,
    room,
    rooms,
    home,
    peer,
    roots,
    total,
    page,
    navigate,
    run,
    refresh,
    setEdit,
    name,
    threads,
    current,
    viewers,
    unread,
    answered,
    selectPost,
  } = model;
  return (
    <section
      className="panel library"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (!me.teacher && !edit && e.dataTransfer.files[0]) {
          drop(e.dataTransfer.files[0]);
          beginEditor();
          setEdit("new");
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
          <span className="total">{total}</span>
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
              setEdit("new");
              beginEditor();
            }}
          >
            <Mic />
            녹음
          </button>
          <button
            disabled={!!edit}
            onClick={() => document.getElementById("audio-picker")?.click()}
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
                setEdit("new");
                beginEditor();
              }
            }}
          />
        </div>
      )}
      {home && rooms.length > 0 && (
        <small>
          새 연습은{" "}
          {rooms
            .map((r) => (r.tutor === me.instructor ? "어드민" : name(r.tutor)))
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
        const replies = threads.get(p.id) ?? [];
        const days = Math.ceil((Date.parse(p.expires!) - Date.now()) / DAY_MS);
        const privateOnly = home && !viewers(p).length;
        const fresh = [p, ...replies].some(unread);
        const feedback = replies.filter((x) => x.kind === "feedback").length;
        return (
          <button
            disabled={!!edit || model.preview}
            className={"item " + (p === current ? "active" : "")}
            key={p.id}
            onClick={() => {
              selectPost(p.id);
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
                  <span className={answered.has(p.id) ? "feedback" : "waiting"}>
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
                  <ReadStatus studio={model} post={p} />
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
                  pathLength={RETENTION_DAYS}
                  strokeDasharray={days + " " + RETENTION_DAYS}
                />
              </svg>
              {days}일 남음
            </span>
            <ChevronRight className="chevron" />
          </button>
        );
      })}
      {total > PAGE_SIZE && (
        <nav className="between" aria-label="녹음 페이지">
          <button
            disabled={!!edit || page === 0}
            onClick={() => navigate(page - 1)}
          >
            이전
          </button>
          <small>
            {page + 1} / {Math.ceil(total / PAGE_SIZE)}
          </small>
          <button
            disabled={!!edit || (page + 1) * PAGE_SIZE >= total}
            onClick={() => navigate(page + 1)}
          >
            다음
          </button>
        </nav>
      )}
    </section>
  );
}
