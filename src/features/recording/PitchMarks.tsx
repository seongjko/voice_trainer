import { useRef, useState, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { MapPinPlus, Play, X } from "lucide-react";
import { db, message } from "../../api";
import { MARK_RATINGS, MARK_TAGS } from "../../config";
import type { StudioModel } from "../studio/useStudio";
import type { Post } from "../../types/studio";

type Span = { start: number; end: number };
type Marked = Post & { mark: NonNullable<Post["mark"]> };
type Rating = keyof typeof MARK_RATINGS;
function stamp(ms: number) {
  const sec = Math.floor(ms / 1000);
  return (
    Math.floor(sec / 60) +
    ":" +
    String(sec % 60).padStart(2, "0") +
    "." +
    String(ms % 1000)
      .padStart(3, "0")
      .slice(0, 2)
  );
}
function time({ start, end }: Span) {
  return stamp(start) + (end > start ? " – " + stamp(end) : "");
}
function label(p: Marked) {
  return p.mark.rating
    ? MARK_RATINGS[p.mark.rating]
    : p.kind === "question"
      ? "질문"
      : "개인 메모";
}
export function PitchMarks({
  model: m,
  post,
  plot,
  heightAt,
  position,
  jump,
  listen,
}: {
  model: StudioModel;
  post: Post;
  plot: HTMLDivElement;
  heightAt: (fraction: number) => number;
  position: number;
  jump: (seconds: number) => void;
  listen: (span: Span) => void;
}) {
  const total = Math.round(post.seconds * 1000);
  const board = m.boardFor(post);
  const teacher = m.me.teacher;
  const privateNote = board === m.me.id;
  const action = privateNote ? "개인 메모" : teacher ? "피드백" : "질문";
  const marks = (m.threads.get(post.id) ?? [])
    .filter((p): p is Marked => !!p.mark)
    .sort((a, b) => a.mark.start - b.mark.start);
  const ids = new Set(marks.map((p) => p.id));
  const roots = marks.filter((p) => !p.mark.target || !ids.has(p.mark.target));
  const [selected, select] = useState("");
  const active = roots.find((p) => p.id === selected);
  const responses = new Map<string, Marked[]>();
  for (const mark of marks) {
    const id = mark.mark.target;
    if (!id) continue;
    const list = responses.get(id) ?? [];
    list.push(mark);
    responses.set(id, list);
  }
  const answers = active ? (responses.get(active.id) ?? []) : [];
  const latest = (p: Marked) => responses.get(p.id)?.[0] ?? p;
  const summary = (p: Marked) =>
    latest(p) === p ? label(p) : "질문 · " + label(latest(p));

  const [editing, edit] = useState(false);
  const [target, reply] = useState<Marked>();
  const [start, from] = useState("0"),
    [end, to] = useState("");
  const [rating, rate] = useState<Rating>("correct");
  const [tags, tag] = useState<string[]>([]);
  const [memo, write] = useState("");
  const [sending, wait] = useState(false);
  const [error, warn] = useState("");
  const drag = useRef<number | null>(null);
  const span = {
    start: Math.round(Number(start) * 1000),
    end: Math.round(Number(end || start) * 1000),
  };
  const valid =
    start !== "" &&
    span.start >= 0 &&
    span.end >= span.start &&
    span.end <= total;
  function setSpan(a: number, b = a) {
    from(String(Math.min(a, b) / 1000));
    to(a === b ? "" : String(Math.max(a, b) / 1000));
  }
  function begin(question?: Marked) {
    const point = Math.min(total, Math.round(position * 1000));
    setSpan(question?.mark.start ?? point, question?.mark.end ?? point);
    jump((question?.mark.start ?? point) / 1000);
    reply(question);
    edit(true);
    warn("");
    write("");
    tag([]);
    rate("correct");
  }
  function at(e: PointerEvent<HTMLDivElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    return Math.round(
      total * Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)),
    );
  }
  function open(p: Marked) {
    select(p.id);
    jump(p.mark.start / 1000);
    void m.acknowledge([post, p, ...(responses.get(p.id) ?? [])]);
  }
  async function save() {
    if (sending || !valid || !memo.trim()) return;
    wait(true);
    warn("");
    try {
      const { data, error } = await db.rpc("mark_pitch", {
        channel: board,
        recording: post.id,
        memo: memo.trim(),
        start_at: span.start,
        end_at: span.end,
        verdict: teacher ? rating : "",
        labels: tags,
        target: target?.id,
      });
      if (error) throw error;
      edit(false);
      select(target?.id ?? data);
      void m.run(m.refresh);
    } catch (e) {
      warn(message(e));
    } finally {
      wait(false);
    }
  }
  function band(range: Span, color: string) {
    return (
      range.end > range.start && (
        <i
          className={"mark-band " + color}
          style={{
            left: (range.start / total) * 100 + "%",
            width: ((range.end - range.start) / total) * 100 + "%",
          }}
        />
      )
    );
  }
  const color = (p: Marked) => p.mark.rating ?? p.kind;
  const xy = (ms: number) => ({
    left: (ms / total) * 100 + "%",
    top: heightAt(ms / total) + "%",
  });
  return (
    <>
      {createPortal(
        <>
          {!editing &&
            roots.map((p) => (
              <div key={p.id}>
                {band(p.mark, color(latest(p)))}
                <button
                  type="button"
                  className={"mark-pin " + color(latest(p))}
                  style={xy(p.mark.start)}
                  aria-label={time(p.mark) + " " + summary(p)}
                  aria-pressed={active === p}
                  onClick={() => open(p)}
                >
                  <i />
                </button>
              </div>
            ))}
          {editing && (
            <>
              {valid && (
                <>
                  {band(span, "draft")}
                  <i className="draft-pin" style={xy(span.start)} />
                </>
              )}
              <div
                className="mark-surface"
                onPointerDown={(e) => {
                  if (target || sending || !e.isPrimary || e.button !== 0)
                    return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  drag.current = at(e);
                  setSpan(drag.current);
                }}
                onPointerMove={(e) => {
                  if (e.isPrimary && drag.current !== null)
                    setSpan(drag.current, at(e));
                }}
                onPointerUp={(e) => {
                  if (!e.isPrimary || drag.current === null) return;
                  const a = drag.current,
                    b = at(e);
                  drag.current = null;
                  const point =
                    (Math.abs(a - b) * e.currentTarget.clientWidth) / total < 4;
                  setSpan(a, point ? a : b);
                  jump((point ? a : Math.min(a, b)) / 1000);
                }}
                onPointerCancel={() => {
                  drag.current = null;
                }}
              />
            </>
          )}
        </>,
        plot,
      )}
      <div className="pitch-marks">
        {!editing ? (
          <>
            <div className="between wrap">
              <button className="add-mark" onClick={() => begin()}>
                <MapPinPlus />
                {action} 표시
              </button>
              {roots.length > 0 && <small>표시 {roots.length}개</small>}
            </div>
            {roots.length > 0 && (
              <div className="mark-list">
                {roots.map((p) => (
                  <button
                    key={p.id}
                    className={color(latest(p))}
                    aria-pressed={active === p}
                    onClick={() => open(p)}
                  >
                    <i />
                    {stamp(p.mark.start)} {summary(p)}
                    {(m.unread(p) || responses.get(p.id)?.some(m.unread)) &&
                      " · 새 글"}
                  </button>
                ))}
              </div>
            )}
            {active && (
              <section className="mark-detail">
                <div className="between">
                  <button onClick={() => listen(active.mark)}>
                    <Play />
                    {time(active.mark)} 듣기
                  </button>
                  <button
                    className="icon"
                    aria-label="표시 닫기"
                    onClick={() => select("")}
                  >
                    <X />
                  </button>
                </div>
                {[active, ...answers].map((p) => (
                  <div key={p.id} className={"mark-body " + color(p)}>
                    <strong>
                      {label(p)} ·{" "}
                      {p.author === m.me.id ? "나" : m.name(p.author)}
                    </strong>
                    <small>{p.mark.tags.map((t) => " #" + t)}</small>
                    <p>{p.body}</p>
                  </div>
                ))}
                {teacher &&
                  active.kind === "question" &&
                  active.room === board && (
                    <button className="add-mark" onClick={() => begin(active)}>
                      이 질문에 답하기
                    </button>
                  )}
              </section>
            )}
          </>
        ) : (
          <form
            className="mark-detail"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <div className="between">
              <strong>{target ? "질문에 답하기" : action + " 표시"}</strong>
              <small>{privateNote ? "나만 보기" : "1:1 게시판"}</small>
            </div>
            {target ? (
              <p>
                {time(target.mark)} · {target.body}
              </p>
            ) : (
              <>
                <small>
                  그래프를 눌러 한 지점, 드래그해 구간을 선택하세요.
                </small>
                <div className="row mark-times">
                  <label>
                    시작(초)
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.001"
                      min="0"
                      max={total / 1000}
                      required
                      value={start}
                      onChange={(e) => from(e.target.value)}
                    />
                  </label>
                  <label>
                    끝(초) · 선택
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.001"
                      min={start}
                      max={total / 1000}
                      placeholder="한 지점"
                      value={end}
                      onChange={(e) => to(e.target.value)}
                    />
                  </label>
                  <button
                    type="button"
                    aria-label="선택한 부분 듣기"
                    className="icon"
                    disabled={!valid}
                    onClick={() => listen(span)}
                  >
                    <Play />
                  </button>
                </div>
                {!valid && (
                  <small>녹음 길이 안에서 시작과 끝을 확인해 주세요.</small>
                )}
              </>
            )}
            {teacher && (
              <>
                <div className="mark-list">
                  {(Object.keys(MARK_RATINGS) as Rating[]).map((k) => (
                    <button
                      type="button"
                      key={k}
                      className={k}
                      aria-pressed={rating === k}
                      onClick={() => rate(k)}
                    >
                      <i />
                      {MARK_RATINGS[k]}
                    </button>
                  ))}
                </div>
                <small>태그 · 선택</small>
                <div className="mark-list">
                  {MARK_TAGS.map((t) => (
                    <button
                      type="button"
                      key={t}
                      aria-pressed={tags.includes(t)}
                      onClick={() =>
                        tag(
                          tags.includes(t)
                            ? tags.filter((x) => x !== t)
                            : [...tags, t],
                        )
                      }
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </>
            )}
            <textarea
              rows={3}
              maxLength={4000}
              aria-label={"음정 " + action}
              placeholder={action + " 내용"}
              value={memo}
              onChange={(e) => write(e.target.value)}
            />
            {error && <p role="alert">{error}</p>}
            <div className="between">
              <button
                type="button"
                disabled={sending}
                onClick={() => edit(false)}
              >
                취소
              </button>
              <button
                className="primary"
                disabled={sending || !valid || !memo.trim()}
              >
                {sending ? "저장 중…" : action + " 저장"}
              </button>
            </div>
          </form>
        )}
      </div>
    </>
  );
}
