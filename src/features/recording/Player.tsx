import { useEffect, useRef, useState } from "react";
import { LoaderCircle, Download, Pause, Play } from "lucide-react";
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

export async function saveAudio(post: Post) {
  const blob = await download(post.id);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = (post.title || "음성") + "." + post.path?.split(".").pop();
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export function Remote({
  post,
  onListen,
  disabled = false,
}: {
  post: Post;
  onListen: () => void;
  disabled?: boolean;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  const [busy, wait] = useState(false),
    [playing, play] = useState(false),
    [position, seek] = useState(0);
  const [error, warn] = useState(""),
    [legacy, analyzeLegacy] = useState<Blob>();
  const oldWave = useWave(legacy);
  const wave = post.peaks.length ? post.peaks : oldWave;
  const duration = post.seconds || 0;
  const source = useRef("");
  useEffect(() => {
    const element = audio.current!;
    return () => {
      element.pause();
      if (source.current) URL.revokeObjectURL(source.current);
    };
  }, []);
  async function toggle() {
    const el = audio.current;
    if (!el || busy || disabled) return;
    if (!el.paused) {
      el.pause();
      return;
    }
    warn("");
    wait(true);
    try {
      if (!source.current) {
        const file = await download(post.id);
        if (audio.current !== el) return;
        if (!post.peaks.length) analyzeLegacy(file);
        source.current = URL.createObjectURL(file);
        el.src = source.current;
      }
      if (document.querySelector("dialog[open]")) return;
      await el.play();
      onListen();
    } catch (e) {
      warn(
        e instanceof DOMException && e.name === "NotAllowedError"
          ? "재생을 다시 눌러 주세요."
          : "음성을 불러올 수 없어요. 연결과 재생 권한을 확인하세요.",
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
          onPlay={(event) => {
            for (const other of document.querySelectorAll("audio"))
              if (other !== event.currentTarget) other.pause();
            play(true);
          }}
          onPause={() => play(false)}
          onTimeUpdate={(e) => seek(e.currentTarget.currentTime)}
          onEnded={() => seek(0)}
        />
        <button
          className="listen"
          aria-label={playing ? "일시정지" : "재생"}
          disabled={busy || disabled}
          onClick={toggle}
        >
          {busy ? (
            <LoaderCircle className="spin" />
          ) : playing ? (
            <Pause />
          ) : (
            <Play />
          )}
        </button>
        <div className="timeline">
          <div
            className={"peaks" + (wave.length ? "" : " ticks")}
            aria-hidden="true"
          >
            {wave.map((v, i) => (
              <i
                key={i}
                className={
                  i < (position / duration) * wave.length ? "past" : ""
                }
                style={{
                  height: Math.min(100, Math.max(7, Math.sqrt(v) * 100)) + "%",
                }}
              />
            ))}
          </div>
          <input
            type="range"
            aria-label="재생 위치"
            min={0}
            max={duration}
            step="any"
            disabled={!source.current || !duration}
            value={position}
            onChange={(e) => {
              audio.current!.currentTime = e.target.valueAsNumber;
              seek(e.target.valueAsNumber);
            }}
          />
        </div>
        <time>{clock(position > 0 ? position : duration)}</time>
      </div>
      {error && <small role="alert">{error}</small>}
    </>
  );
}
