import { useEffect, useRef, useState } from "react";
import { Download, Pause, Play } from "lucide-react";
import { download } from "../../services/audio";
import type { Post } from "../../types/studio";
import { analyze } from "./analysis";
export const clock = (s: number) =>
  [Math.floor(s / 60), Math.floor(s % 60)]
    .map((x) => String(x).padStart(2, "0"))
    .join(":");
function useWave(blob?: Blob) {
  const [wave, draw] = useState<number[]>([]);
  useEffect(() => {
    let current = true;
    draw([]);
    if (blob)
      void analyze(blob)
        .then(({ peaks }) => {
          if (current) draw(peaks);
        })
        .catch(() => {});
    return () => {
      current = false;
    };
  }, [blob]);
  return wave;
}
export function Player({ blob, name }: { blob: Blob; name: string }) {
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
