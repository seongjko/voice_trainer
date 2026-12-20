import { useEffect, useRef, useState } from "react";
import { Mic, Pause, Play, Square, Upload } from "lucide-react";
import { Player, clock } from "./Player";
import { analyze } from "./analysis";
import { db, message } from "../../api";
import { upload, composePost } from "../../services/audio";
import { useRecorder } from "./useRecorder";
import { MAX_BYTES, MAX_FILE_MIB } from "../../config";
const types: Record<string, string> = {
  mp3: "audio/mpeg",
  webm: "audio/webm",
  m4a: "audio/mp4",
  mp4: "audio/mp4",
  wav: "audio/wav",
  ogg: "audio/ogg",
};
export default function Editor({
  autoRecord = false,
  personal = false,
  question = false,
  room,
  reply,
  done,
  initial,
  initialText = "",
  destination,
}: {
  autoRecord?: boolean;
  personal?: boolean;
  question?: boolean;
  room: string;
  reply?: string;
  done: (id?: string) => void;
  initial?: File;
  initialText?: string;
  destination: string;
}) {
  const [file, choose] = useState<File>(),
    [title, name] = useState(""),
    [body, note] = useState(initialText),
    [error, warn] = useState(""),
    [time, tick] = useState(0),
    [progress, show] = useState(-1);
  const abort = useRef(new AbortController()),
    picker = useRef<HTMLInputElement>(null);
  const busy = progress >= 0;
  const [automatic, setAutomatic] = useState(false);
  const revision = useRef(0);
  const { state, level, start, toggle, finish } = useRecorder({
    prepare() {
      revision.current++;
      choose(undefined);
    },
    tick,
    warn,
    onFile: (file) => load(file, true),
  });
  async function load(f: File, recorded = false) {
    const attempt = ++revision.current;
    warn("");
    choose(undefined);
    if (!f.size)
      return warn("빈 파일이에요. 원본 파일을 확인한 뒤 다시 선택해 주세요.");
    if (f.size > MAX_BYTES)
      return warn(
        recorded
          ? "녹음이 " + MAX_FILE_MIB + "MB를 넘었어요. 더 짧게 녹음해 주세요."
          : "파일이 " +
              MAX_FILE_MIB +
              "MB를 넘었어요. 더 작은 파일을 선택해 주세요.",
      );
    const ext = f.name.split(".").pop()!.toLowerCase();
    if (!Object.hasOwn(types, ext))
      return warn(
        "지원하지 않는 형식이에요. MP3, WAV, M4A, MP4, OGG, WebM 파일을 선택해 주세요.",
      );
    try {
      const normalized = new File([f], f.name, { type: types[ext] });
      const { duration } = await analyze(normalized);
      if (attempt !== revision.current) return;
      tick(duration);
      choose(normalized);
      setAutomatic(recorded);
      if (!reply) name(f.name.replace(/\.[^.]+$/, "").slice(0, 120));
    } catch {
      if (attempt === revision.current)
        warn(
          recorded
            ? "녹음을 재생할 수 없어요. Safari나 Chrome에서 다시 녹음해 주세요."
            : "이 기기에서 재생할 수 없는 파일입니다. 다른 형식을 선택하세요.",
        );
    }
  }
  useEffect(() => {
    if (initial) void load(initial);
    else if (autoRecord) void start();
    return () => {
      revision.current++;
      abort.current.abort();
    };
  }, []);
  async function send() {
    warn("");
    show(0);
    const ctl = new AbortController();
    abort.current = ctl;
    try {
      const post = await composePost(
        room,
        title,
        body,
        reply,
        file,
        time,
        automatic,
      );
      if (file) {
        await upload(file, post.path!, ctl.signal, show);
        ctl.signal.throwIfAborted();
        const { peaks } = await analyze(file);
        const { error } = await db.rpc("publish_audio", {
          item: post.id,
          waveform: peaks.map((v) => Math.min(100, Math.round(v * 100))),
        });
        if (error) throw error;
      }
      done(reply || post.id);
    } catch (e) {
      warn(ctl.signal.aborted ? "업로드를 취소했습니다." : message(e));
    } finally {
      show(-1);
    }
  }
  return (
    <section
      className="editor"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (!busy && !state && e.dataTransfer.files[0])
          void load(e.dataTransfer.files[0]);
      }}
    >
      <h3>
        {personal
          ? reply
            ? "개인 메모"
            : "새 연습 녹음"
          : reply
            ? question
              ? "선생님께 질문하기"
              : "피드백 작성"
            : "게시판에 녹음 올리기"}
      </h3>
      <small className="destination">{destination}</small>
      {state ? (
        <>
          <h2>{clock(time)}</h2>
          <progress max="100" value={state === "paused" ? 0 : level} />
          <div className="row">
            {state !== "loading" && (
              <>
                <button onClick={toggle}>
                  {state === "paused" ? (
                    <>
                      <Play />
                      재개
                    </>
                  ) : (
                    <>
                      <Pause />
                      일시정지
                    </>
                  )}
                </button>
                <button className="stop" onClick={finish}>
                  <Square />
                  종료
                </button>
              </>
            )}
          </div>
        </>
      ) : (
        <>
          {file && (
            <>
              <Player blob={file} name={file.name} />
              {!reply && (
                <input
                  aria-label="녹음 제목"
                  maxLength={120}
                  value={title}
                  onChange={(e) => {
                    setAutomatic(false);
                    name(e.target.value);
                  }}
                  placeholder="녹음 제목"
                />
              )}
            </>
          )}
          <div className="row">
            <button disabled={busy} onClick={start}>
              <Mic />
              {file ? "다시 녹음" : "녹음 시작"}
            </button>
            <button disabled={busy} onClick={() => picker.current?.click()}>
              <Upload />
              파일 선택
            </button>
          </div>
          <input
            hidden
            type="file"
            accept="audio/*,.m4a,.webm,.mp4"
            ref={picker}
            onChange={(e) => {
              if (e.target.files?.[0]) void load(e.target.files[0]);
              e.target.value = "";
            }}
          />
          <small>음성 파일 최대 {MAX_FILE_MIB}MB</small>
          <textarea
            maxLength={4000}
            placeholder={
              personal && reply
                ? "나만 볼 수 있는 메모"
                : reply
                  ? question
                    ? "선생님께 궁금한 점을 적어 주세요"
                    : "학생에게 전할 피드백을 입력하세요"
                  : personal
                    ? "녹음 설명 (공유하면 함께 공개돼요)"
                    : "선생님께 전할 질문이나 설명"
            }
            value={body}
            onChange={(e) => note(e.target.value)}
          />
          {busy && <progress max={100} value={progress} />}
          {(!error || file || (reply && body.trim())) && (
            <button
              className="primary full"
              disabled={
                busy || !(reply ? body.trim() || file : file && title.trim())
              }
              onClick={send}
            >
              {busy
                ? progress + "%"
                : error && file
                  ? "다시 시도"
                  : personal
                    ? "저장하기"
                    : question
                      ? "질문 보내기"
                      : reply
                        ? "피드백 보내기"
                        : "공유하기"}
            </button>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <button
        className="link"
        onClick={() => (busy ? abort.current.abort() : done())}
      >
        {busy ? "업로드 취소" : "취소"}
      </button>
    </section>
  );
}
