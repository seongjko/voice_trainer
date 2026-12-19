import { useEffect, useRef, useState } from "react";
import { Download, Mic, Pause, Play, Square, Upload } from "lucide-react";
import { act, download, message, rpc, upload, type Post } from "./api";
const types: Record<string, string> = {
  mp3: "audio/mpeg",
  webm: "audio/webm",
  m4a: "audio/mp4",
  mp4: "audio/mp4",
  wav: "audio/wav",
  ogg: "audio/ogg",
};
export const clock = (s: number) =>
  [Math.floor(s / 60), Math.floor(s % 60)]
    .map((x) => String(x).padStart(2, "0"))
    .join(":");
function useWave(blob?: Blob) {
  const [wave, draw] = useState<number[]>([]);
  useEffect(() => {
    if (!blob) return;
    blob
      .arrayBuffer()
      .then((b) => new OfflineAudioContext(1, 1, 12000).decodeAudioData(b))
      .then((buf) => {
        const raw = buf.getChannelData(0),
          step = Math.ceil(raw.length / 100);
        draw(
          Array.from({ length: 100 }, (_, i) =>
            raw
              .subarray(i * step, (i + 1) * step)
              .reduce((p, x) => Math.max(p, Math.abs(x)), 0),
          ),
        );
      })
      .catch(() => draw([]));
  }, [blob]);
  return wave;
}
function Player({ blob, name }: { blob: Blob; name: string }) {
  const [url, set] = useState("");
  const wave = useWave(blob),
    ref = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const u = URL.createObjectURL(blob);
    set(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return (
    <>
      {!!wave.length && (
        <div
          className="wave"
          onClick={(e) => {
            const a = ref.current!,
              r = e.currentTarget.getBoundingClientRect();
            if (isFinite(a.duration))
              a.currentTime = (a.duration * (e.clientX - r.left)) / r.width;
          }}
        >
          {wave.map((x, i) => (
            <i key={i} style={{ height: Math.max(4, x * 100) + "%" }} />
          ))}
        </div>
      )}
      <div className="row">
        <audio ref={ref} controls src={url} />
        <a aria-label="다운로드" download={name} href={url}>
          <Download />
        </a>
      </div>
    </>
  );
}

export function Remote({ post }: { post: Post }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [blob, setBlob] = useState<Blob>(),
    [busy, wait] = useState(false),
    [error, warn] = useState(""),
    [playing, play] = useState(false),
    [position, seek] = useState(0);
  const wave = useWave(blob);
  const duration = post.seconds || 0;
  const source = useRef("");
  useEffect(
    () => () => {
      if (source.current) URL.revokeObjectURL(source.current);
    },
    [],
  );
  async function action(save: boolean) {
    const a = audio.current;
    if (!a || busy) return;
    warn("");
    if (!save && !a.paused) {
      a.pause();
      return;
    }
    wait(true);
    try {
      if (!source.current) {
        const file = await download(post.id);
        if (audio.current !== a) return;
        setBlob(file);
        source.current = URL.createObjectURL(file);
        a.src = source.current;
      }
      if (save) {
        const link = document.createElement("a");
        link.download =
          (post.title || "음성") + "." + post.path?.split(".").pop();
        link.href = source.current;
        link.click();
      } else await a.play();
    } catch (e) {
      warn(
        e instanceof DOMException && e.name === "NotAllowedError"
          ? "재생을 다시 눌러 주세요."
          : "파일을 열지 못했어요. 다시 시도해 주세요.",
      );
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <div className="deck">
        <audio
          ref={audio}
          onPlaying={() => play(true)}
          onPause={() => play(false)}
          onTimeUpdate={(e) => seek(e.currentTarget.currentTime)}
        />
        <button
          className="listen"
          aria-label={playing ? "일시정지" : "재생"}
          disabled={busy}
          onClick={() => action(false)}
        >
          {playing ? <Pause /> : <Play />}
        </button>
        <div className="timeline">
          {wave.length > 0 && (
            <div
              className="peaks"
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const next = (duration * (e.clientX - rect.left)) / rect.width;
                audio.current!.currentTime = next;
                seek(next);
              }}
            >
              {wave.map((v, i) => (
                <i
                  key={i}
                  style={{
                    height: Math.max(6, v * 100) + "%",
                    background:
                      i < (position / duration) * 100 ? "#bafa66" : undefined,
                  }}
                />
              ))}
            </div>
          )}
          <input
            type="range"
            aria-label="재생 위치"
            min={0}
            max={duration}
            step="any"
            disabled={!blob}
            value={position}
            onChange={(e) => {
              audio.current!.currentTime = e.target.valueAsNumber;
              seek(e.target.valueAsNumber);
            }}
          />
          <div>
            {busy ? "불러오는 중…" : clock(position)}
            <span>{clock(duration)}</span>
          </div>
        </div>
        <button
          className="save"
          aria-label="다운로드"
          title="다운로드"
          disabled={busy}
          onClick={() => action(true)}
        >
          <Download />
        </button>
      </div>
      {error && <small role="alert">{error}</small>}
    </>
  );
}
export default function Editor({
  autoRecord = false,
  personal = false,
  question = false,
  room,
  reply,
  done,
  initial,
}: {
  autoRecord?: boolean;
  personal?: boolean;
  question?: boolean;
  room: string;
  reply?: string;
  done: (id?: string) => void;
  initial?: File;
}) {
  const [file, choose] = useState<File>(),
    [title, name] = useState(""),
    [body, note] = useState(""),
    [error, warn] = useState(""),
    [time, tick] = useState(0),
    [level, meter] = useState(0),
    [state, record] = useState(""),
    [progress, show] = useState(-1);
  const mic = useRef<MediaRecorder | null>(null),
    stop = useRef(() => {}),
    abort = useRef(new AbortController()),
    picker = useRef<HTMLInputElement>(null);
  const busy = progress >= 0;
  async function load(f: File) {
    warn("");
    choose(undefined);
    const ext = f.name.split(".").pop()!.toLowerCase();
    if (!Object.hasOwn(types, ext) || !f.size || f.size > 52428800)
      return warn("50MB 이하 MP3, WAV, M4A, MP4, OGG, WebM 파일을 선택하세요.");
    try {
      const buf = await new OfflineAudioContext(1, 1, 12000).decodeAudioData(
        await f.arrayBuffer(),
      );
      tick(buf.duration);
      choose(new File([f], f.name, { type: types[ext] }));
      if (!reply) name(f.name.replace(/\.[^.]+$/, "").slice(0, 120));
    } catch {
      warn("이 기기에서 재생할 수 없는 파일입니다. 다른 형식을 선택하세요.");
    }
  }
  useEffect(() => {
    if (initial) void load(initial);
    else if (autoRecord) void start();
    return () => {
      stop.current();
      abort.current.abort();
    };
  }, []);
  async function start() {
    warn("");
    record("loading");
    choose(undefined);
    let canceled = false;
    stop.current = () => {
      canceled = true;
    };
    try {
      const ctx = new AudioContext();
      void ctx.resume();
      stop.current = () => {
        canceled = true;
        void ctx.close();
      };
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          autoGainControl: false,
          noiseSuppression: false,
          echoCancellation: false,
        },
      });
      const release = () => {
        stream.getTracks().forEach((t) => t.stop());
        if (ctx.state !== "closed") void ctx.close();
      };
      if (canceled) return release();
      stop.current = release;
      const mimeType = [
        "audio/mp4",
        "audio/webm;codecs=opus",
        "audio/ogg;codecs=opus",
      ].find((x) => MediaRecorder.isTypeSupported(x));
      const r = new MediaRecorder(stream, mimeType ? { mimeType } : {});
      mic.current = r;
      const chunks: Blob[] = [],
        an = ctx.createAnalyser(),
        data = new Uint8Array(512);
      ctx.createMediaStreamSource(stream).connect(an);
      let elapsed = 0,
        last = performance.now(),
        size = 0;
      const timer = setInterval(() => {
        const now = performance.now();
        if (r.state === "recording") {
          elapsed += now - last;
          tick(elapsed / 1000);
          an.getByteTimeDomainData(data);
          meter(
            Math.min(
              100,
              Math.max(...data.map((n) => Math.abs(n - 128))) * 1.6,
            ),
          );
        }
        last = now;
      }, 100);
      stop.current = () => {
        clearInterval(timer);
        r.onstop = null;
        if (r.state !== "inactive") r.stop();
        release();
      };
      const fail = () => {
        stop.current();
        record("");
        warn("녹음이 중단되었습니다. 마이크 연결을 확인하세요.");
      };
      r.onerror = fail;
      stream.getAudioTracks()[0].onended = fail;
      r.ondataavailable = (e) => {
        chunks.push(e.data);
        size += e.data.size;
        if (size > 51e6 && r.state !== "inactive") r.stop();
      };
      r.onstop = () => {
        stop.current();
        record("");
        const type = chunks[0]?.type || r.mimeType;
        void load(
          new File(
            chunks,
            "보컬 연습 " +
              new Date().toLocaleDateString("ko") +
              "." +
              (type.includes("mp4")
                ? "m4a"
                : type.includes("ogg")
                  ? "ogg"
                  : "webm"),
            { type },
          ),
        );
      };
      r.start(1000);
      tick(0);
      record("recording");
    } catch {
      stop.current();
      record("");
      warn("마이크 권한과 HTTPS 연결, 브라우저 녹음 지원 여부를 확인하세요.");
    }
  }
  async function send() {
    warn("");
    show(0);
    const ctl = new AbortController();
    abort.current = ctl;
    try {
      const post: Post = await rpc("compose", {
        channel: room,
        heading: title.trim(),
        memo: body.trim(),
        reply: reply || null,
        ext: file?.name.split(".").pop()?.toLowerCase() || null,
        duration: file ? time : null,
      });
      if (file) {
        await upload(file, post.path!, ctl.signal, show);
        ctl.signal.throwIfAborted();
        await act(post.id, "publish");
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
            : "새 녹음 공유"}
      </h3>
      {state ? (
        <>
          <h2>{clock(time)}</h2>
          <progress max="100" value={state === "paused" ? 0 : level} />
          <div className="row">
            {state !== "loading" && (
              <>
                <button
                  onClick={() => {
                    const r = mic.current!;
                    if (state === "paused") {
                      r.resume();
                      record("recording");
                    } else {
                      r.pause();
                      record("paused");
                    }
                  }}
                >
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
                <button onClick={() => mic.current?.stop()}>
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
                  onChange={(e) => name(e.target.value)}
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
          <small>파일을 끌어 놓거나 선택하세요 · 최대 50MB</small>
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
                    ? "메모 (선택)"
                    : "선생님께 전할 메모 (선택)"
            }
            value={body}
            onChange={(e) => note(e.target.value)}
          />
          {busy && <progress max={100} value={progress} />}
          <button
            className="primary full"
            disabled={
              busy || !(reply ? body.trim() || file : file && title.trim())
            }
            onClick={send}
          >
            {busy
              ? progress + "%"
              : error
                ? "다시 시도"
                : personal
                  ? "저장하기"
                  : question
                    ? "질문 보내기"
                    : reply
                      ? "피드백 보내기"
                      : "공유하기"}
          </button>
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
