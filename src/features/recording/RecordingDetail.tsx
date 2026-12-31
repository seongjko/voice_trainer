import { useEffect, useRef, useState } from "react";
import { composePost } from "../../services/audio";
import { db, message } from "../../api";
import {
  Mic,
  Star,
  Paperclip,
  Send,
  LockKeyhole,
  MessageCircle,
  NotebookPen,
  ChevronDown,
  Clock3,
  CheckCheck,
  CalendarClock,
} from "lucide-react";
import type { StudioModel } from "../studio/useStudio";
import type { Post } from "../../types/studio";
import { DAY_MS, MARK_RATINGS } from "../../config";
import { Remote } from "./Player";
import Editor from "./Editor";
import { Dialog } from "./Dialog";
import { practiceDate, ReadStatus } from "./ReadStatus";
import { PostMenu, Share } from "./PostMenu";

type Props = { model: StudioModel; post: Post };
const time = new Intl.DateTimeFormat("ko-KR", {
  hour: "numeric",
  minute: "2-digit",
});
function Remaining({ post }: { post: Post }) {
  if (!post.expires) return null;
  const days = Math.max(
    0,
    Math.ceil((Date.parse(post.expires) - Date.now()) / DAY_MS),
  );
  return (
    <small className={days < 3 ? "soon" : ""}>
      <CalendarClock />
      {days ? days + "일 남음" : "만료"}
    </small>
  );
}
function Reply({ model: m, post: p }: Props) {
  const own = p.author === m.me.id;
  const note = p.kind === "private_note";
  return (
    <article className={"reply " + p.kind}>
      <div className="byline">
        <strong>
          {note ? (
            <>
              <LockKeyhole />
              개인 메모
            </>
          ) : own ? (
            "나"
          ) : (
            m.name(p.author)
          )}
        </strong>
        {!note && <b>{p.kind === "feedback" ? "피드백" : "질문"}</b>}
        <time>{practiceDate.format(new Date(p.created))}</time>
        <PostMenu post={p} model={m} />
      </div>
      {p.mark && (
        <small>
          {p.mark.start / 1000}초
          {p.mark.end > p.mark.start && " – " + p.mark.end / 1000 + "초"}
          {p.mark.rating && " · " + MARK_RATINGS[p.mark.rating]}{" "}
          {p.mark.tags.join(" · ")}
        </small>
      )}
      {p.body && <p>{p.body}</p>}
      {p.path && (
        <Remote post={p} model={m} onListen={() => m.acknowledge([p])} />
      )}
      <div className="receipt">
        {own && !note && <ReadStatus studio={m} post={p} />}
        <Remaining post={p} />
      </div>
    </article>
  );
}
function Discussion({ model: m, post }: Props) {
  const { me, thread, edit } = m;
  const home = m.home && post.room === me.id;
  const [attachment, attach] = useState<File>();
  const [draft, write] = useState("");
  const [sending, wait] = useState(false);
  const [error, warn] = useState("");
  const picker = useRef<HTMLInputElement>(null);
  const discussion = useRef<HTMLDivElement>(null);
  useEffect(() => {
    discussion.current?.scrollIntoView({ block: "nearest" });
  }, [post.id, thread.length]);
  const notes = thread.filter((p) => p.kind === "private_note");
  const replies = thread.filter((p) => p.kind !== "private_note");
  const label = home
    ? "개인 메모 작성"
    : me.teacher
      ? "피드백 작성"
      : "질문 작성";
  const board = m.boardFor(post);
  const partner = m.rooms.find((r) => r.id === board);
  const destination = home
    ? "나만 보기"
    : (partner ? m.peer(partner) : "상대방") + " · 1:1 게시판";
  const sendLabel = home
    ? "메모 저장"
    : me.teacher
      ? "피드백 보내기"
      : "질문 보내기";
  function attachAudio(file?: File) {
    attach(file);
    m.setEdit("reply");
  }
  async function send() {
    wait(true);
    warn("");
    try {
      await composePost(board, "", draft, post.id, undefined, 0, false);
      write("");
      m.done(post.id);
    } catch (e) {
      warn(message(e));
    } finally {
      wait(false);
    }
  }
  return (
    <div ref={discussion} className="discussion" id="detail">
      {home && notes.length > 0 && (
        <section className="journal">
          {notes.map((p) => (
            <Reply model={m} post={p} key={p.id} />
          ))}
        </section>
      )}
      {replies.length > 0 && (
        <section className="journal">
          {replies.map((p) => (
            <Reply model={m} post={p} key={p.id} />
          ))}
        </section>
      )}
      {!replies.length && !home && (
        <small>
          {me.teacher
            ? "녹음을 듣고 첫 피드백을 남겨 보세요."
            : "선생님에게 질문이나 음성을 남겨 보세요."}
        </small>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="comment-entry">
        <input
          type="file"
          hidden
          ref={picker}
          accept="audio/*,.mp4,.m4a,.webm"
          onChange={(e) => {
            const audio = e.target.files?.[0];
            if (audio) attachAudio(audio);
            e.target.value = "";
          }}
        />
        <button
          className="icon"
          disabled={sending}
          aria-label="답글에 음성 파일 첨부"
          title="음성 파일 첨부"
          onClick={() => picker.current?.click()}
        >
          <Paperclip />
        </button>
        <textarea
          aria-label={label}
          placeholder={
            home
              ? "나만 볼 수 있는 메모"
              : me.teacher
                ? "피드백을 남겨 주세요"
                : "선생님께 질문을 남겨 보세요"
          }
          value={draft}
          rows={1}
          maxLength={4000}
          disabled={sending}
          onChange={(e) => write(e.target.value)}
        />
        <button
          className="voice"
          disabled={sending}
          aria-label="음성으로 작성"
          title="음성으로 작성"
          onClick={() => attachAudio()}
        >
          <Mic />
        </button>
        {draft.trim() && (
          <button
            className="submit"
            aria-label={sendLabel}
            title={sendLabel}
            disabled={sending}
            onClick={send}
          >
            <Send />
          </button>
        )}
      </div>
      {edit === "reply" && (
        <Dialog label={label} close={() => m.done()}>
          <Editor
            question={!home && !me.teacher}
            personal={home}
            room={board}
            reply={post.id}
            autoRecord={!attachment}
            initial={attachment}
            initialText={draft}
            done={(id) => {
              if (id) write("");
              m.done(id);
            }}
            destination={destination}
          />
        </Dialog>
      )}
    </div>
  );
}
export function RecordingCard({ model: m, post: p }: Props) {
  const { me, preview } = m;
  const home = m.home && p.room === me.id;
  const opened = m.current?.id === p.id;
  const replies = m.threads.get(p.id) ?? [];
  const fresh = [p, ...replies].some(m.unread);
  const shared = !home || m.viewers(p).length > 0;
  const feedback = replies.filter((r) => r.kind === "feedback").length;
  const title = p.automatic_title
    ? time.format(new Date(p.created)) + " 연습"
    : p.title;
  const toggle = () => {
    if (!preview && !m.edit) m.selectPost(opened ? "" : p.id);
  };
  return (
    <article
      className={"item recording" + (opened ? " opened" : "")}
      aria-busy={preview}
    >
      <div className="post-top">
        <div className="post-meta">
          {m.starred && !home && (
            <strong>
              {m.name(m.rooms.find((r) => r.id === p.room)?.tutor ?? "")} 선생님
              게시판
            </strong>
          )}
          {me.teacher && <strong>{m.name(p.author)}</strong>}
          {!p.automatic_title && (
            <time>{time.format(new Date(p.created))}</time>
          )}
          {fresh && (
            <b className="new">
              <i className="dot" />새 소식
            </b>
          )}
          {me.teacher ? (
            feedback ? (
              <span className="answered">
                <CheckCheck />
                피드백 완료
              </span>
            ) : (
              <span className="pending">
                <Clock3 />
                피드백 대기
              </span>
            )
          ) : shared ? (
            <ReadStatus studio={m} post={p} detail={opened} />
          ) : (
            <span>
              <LockKeyhole />
              나만 보기
            </span>
          )}
        </div>
        {!me.teacher && me.id === p.author && (
          <button
            className="icon favorite"
            disabled={preview || m.busy || !!m.edit}
            aria-label={p.starred ? "별표 해제" : "별표 추가"}
            title={p.starred ? "별표 해제" : "잘된 연습에 추가"}
            aria-pressed={p.starred}
            onClick={() =>
              m.change(() => {
                const table = db.from("recording_stars");
                const star = { owner: me.id, recording: p.id };
                return p.starred
                  ? table.delete().match(star)
                  : table.insert(star);
              })
            }
          >
            <Star />
          </button>
        )}
        <PostMenu model={m} post={p} />
      </div>
      <h3>
        <button
          className="post-title"
          disabled={preview || !!m.edit}
          aria-expanded={opened}
          onClick={toggle}
        >
          {preview ? time.format(new Date(p.created)) + " 연습" : title}
        </button>
      </h3>
      {p.body && (
        <p className="description" onClick={toggle}>
          {p.body}
        </p>
      )}
      {(p.path || preview) && (
        <Remote
          post={p}
          model={m}
          disabled={preview}
          onListen={() => m.acknowledge([p])}
        />
      )}
      <div className="post-bottom">
        <button
          disabled={preview || !!m.edit}
          aria-expanded={opened}
          onClick={toggle}
          className="thread-toggle"
        >
          {home && !shared ? <NotebookPen /> : <MessageCircle />}
          {home && !shared ? "메모" : "답글"}
          {replies.length > 0 && <b>{replies.length}</b>}
          <ChevronDown />
        </button>
        {home && <Share model={m} post={p} />}
        <Remaining post={p} />
      </div>
      {opened && <Discussion model={m} post={p} />}
    </article>
  );
}
