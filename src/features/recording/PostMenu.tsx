import { useRef, useState, useEffect } from "react";
import {
  Download,
  Ellipsis,
  Trash2,
  Send,
  Check,
  LockKeyhole,
} from "lucide-react";
import { act, db } from "../../api";
import type { Post } from "../../types/studio";
import type { StudioModel } from "../studio/useStudio";
import { saveAudio } from "./Player";
import { Dialog } from "./Dialog";
const labels = {
  recording: "녹음",
  question: "질문",
  feedback: "피드백",
  private_note: "메모",
};
export function PostMenu({
  model: m,
  post: p,
}: {
  model: StudioModel;
  post: Post;
}) {
  const [open, toggle] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    function out(e: Event) {
      if (!wrapper.current?.contains(e.target as Node)) toggle(false);
    }
    function esc(e: KeyboardEvent) {
      if (e.key === "Escape") toggle(false);
    }
    document.addEventListener("pointerdown", out);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", out);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  if (!p.path && p.author !== m.me.id) return null;
  const label = labels[p.kind];
  return (
    <div className="menu" ref={wrapper}>
      <button
        className="icon"
        aria-expanded={open}
        aria-label={label + " 메뉴"}
        disabled={m.preview || !!m.edit}
        onClick={() => toggle(!open)}
      >
        <Ellipsis />
      </button>
      {open && (
        <div className="menu-list">
          {p.path && (
            <button
              onClick={() => {
                toggle(false);
                void m.run(() => saveAudio(p));
              }}
            >
              <Download />
              다운로드
            </button>
          )}
          {p.author === m.me.id && (
            <button
              className="danger"
              aria-label={label + " 삭제"}
              onClick={() => {
                toggle(false);
                if (
                  confirm(
                    p.parent
                      ? "이 내용을 삭제할까요?"
                      : "녹음과 연결된 모든 게시판의 답글을 함께 삭제할까요?",
                  )
                )
                  void m.run(async () => {
                    await act(p.id, "delete");
                    m.invalidate();
                    await m.refresh();
                  });
              }}
            >
              <Trash2 />
              삭제
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function Share({ model: m, post }: { model: StudioModel; post: Post }) {
  const [opened, show] = useState(false);
  const [target, choose] = useState("");
  const [sending, wait] = useState(false);
  const peers = m.viewers(post);
  function close() {
    if (!sending) {
      show(false);
      choose("");
    }
  }
  async function send() {
    wait(true);
    await m.run(async () => {
      const { error } = await db.rpc("share_recording", {
        item: post.id,
        target,
      });
      if (error) throw error;
      m.invalidate();
      await m.refresh();
      show(false);
      choose("");
    });
    wait(false);
  }
  return (
    <>
      <button
        className="share"
        disabled={m.preview || !!m.edit}
        onClick={() => show(true)}
      >
        <Send />
        {peers.length ? peers.length + "명과 공유 중" : "공유하기"}
      </button>
      {opened && (
        <Dialog label="게시판에 공유" close={close}>
          <section className="share-panel">
            <h3>게시판에 공유</h3>
            <p>
              녹음과 제목, 녹음 설명이 선택한 선생님에게 공개돼요. 보관 기한은
              그대로예요.
            </p>
            <small>
              <LockKeyhole />
              개인 메모와 다른 선생님의 답글은 공유되지 않아요.
            </small>
            {m.rooms.map((r) => (
              <button
                key={r.id}
                className="recipient"
                aria-pressed={r.id === target}
                disabled={sending || peers.includes(r)}
                onClick={() => choose(r.id)}
              >
                {m.peer(r)}
                {peers.includes(r) ? (
                  <small>공유 중</small>
                ) : r.id === target ? (
                  <Check />
                ) : null}
              </button>
            ))}
            {!m.rooms.length && (
              <button
                className="primary full"
                onClick={() => {
                  close();
                  window.scrollTo(0, 0);
                  m.show(true);
                }}
              >
                선생님 연결
              </button>
            )}
            {m.error && <p role="alert">{m.error}</p>}
            <div className="row">
              <button disabled={sending} onClick={close}>
                닫기
              </button>
              {!!m.rooms.length && (
                <button
                  disabled={!target || sending}
                  className="primary"
                  onClick={send}
                >
                  {sending ? "공유 중…" : "선택한 게시판에 공유"}
                </button>
              )}
            </div>
          </section>
        </Dialog>
      )}
    </>
  );
}
