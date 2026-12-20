import { useEffect, useRef, useState } from "react";
import { LoaderCircle, Download, Pause, Play } from "lucide-react";
import { download, streamRecording } from "../../services/audio";
import type { Post } from "../../types/studio";
import { PitchView, usePitch } from "./PitchView";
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
  const pitch = usePitch(post.id, legacy);
  const oldWave = useWave(legacy);
  const wave = post.peaks.length ? post.peaks : oldWave;
  const duration = post.seconds || 0;
  const playhead = useRef<HTMLDivElement>(null);
  const showPlayhead = pitch.visible && !!pitch.chart && duration > 0;
  useEffect(() => {
    const line = playhead.current,
      el = audio.current;
    if (!showPlayhead || !playing || !line || !el) return;
    let frame: number;
    const move = () => {
      line.style.left = Math.min(100, (100 * el.currentTime) / duration) + "%";
      frame = requestAnimationFrame(move);
    };
    frame = requestAnimationFrame(move);
    return () => cancelAnimationFrame(frame);
  }, [showPlayhead, playing, duration]);
  const dispose = useRef<() => void>(undefined);
  useEffect(() => {
    const element = audio.current!;
    return () => {
      element.pause();
      dispose.current?.();
      element.removeAttribute("src");
      element.load();
    };
  }, []);
  function playbackError(el: HTMLAudioElement) {
    if (!el.error) return;
    dispose.current?.();
    dispose.current = undefined;
    el.removeAttribute("src");
    el.load();
    play(false);
    seek(0);
    warn("음성을 불러올 수 없어요. 연결과 재생 권한을 확인하세요.");
  }
  function seekTo(seconds: number) {
    if (audio.current?.src) audio.current.currentTime = seconds;
    seek(seconds);
  }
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
      if (!el.src) {
        const stream = streamRecording(
          post.id,
          post.peaks.length ? undefined : analyzeLegacy,
        );
        if (stream) {
          dispose.current = stream.dispose;
          el.src = stream.url;
        } else {
          const file = await download(post.id);
          if (audio.current !== el) return;
          if (!post.peaks.length) analyzeLegacy(file);
          const url = URL.createObjectURL(file);
          dispose.current = () => URL.revokeObjectURL(url);
          el.src = url;
        }
        if (position > 0) el.currentTime = position;
      }
      if (document.querySelector("dialog[open]")) return;
      await el.play();
      onListen();
    } catch (e) {
      if (
        audio.current !== el ||
        (e instanceof DOMException && e.name === "AbortError")
      )
        return;
      if (el.error) return playbackError(el);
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
      <div className="view-picker" role="group" aria-label="녹음 보기">
        <button
          disabled={disabled}
          aria-pressed={!pitch.visible}
          onClick={() => pitch.show(false)}
        >
          파형
        </button>
        <button
          disabled={disabled}
          aria-pressed={pitch.visible}
          onClick={() => pitch.show(true)}
        >
          음정
        </button>
      </div>
      <div className={pitch.visible ? "deck pitch" : "deck"}>
        <audio
          ref={audio}
          onError={(event) => playbackError(event.currentTarget)}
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
        <div
          className="timeline"
          style={
            pitch.visible && pitch.chart
              ? { height: pitch.chart.lines.length * 22 }
              : undefined
          }
        >
          {pitch.visible ? (
            <PitchView
              pitch={pitch}
              progress={duration ? position / duration : 0}
            />
          ) : (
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
                    height:
                      Math.min(100, Math.max(7, Math.sqrt(v) * 100)) + "%",
                  }}
                />
              ))}
            </div>
          )}
          {showPlayhead && (
            <div
              ref={playhead}
              className="pitch-playhead"
              aria-hidden="true"
              style={{
                left: playing
                  ? undefined
                  : Math.min(100, (100 * position) / duration) + "%",
              }}
            />
          )}
          <input
            type="range"
            aria-label="재생 위치"
            min={0}
            max={duration}
            step="any"
            disabled={
              disabled || !duration || (!audio.current?.src && !pitch.chart)
            }
            value={position}
            onChange={(e) => seekTo(e.target.valueAsNumber)}
          />
          {pitch.visible &&
            pitch.chart?.markers.map(({ fraction, y }) => {
              const seconds = fraction * duration;
              const label = clock(seconds) + " 음색 변화";
              return (
                <button
                  key={fraction}
                  className="timbre-point"
                  aria-label={label}
                  title={label}
                  disabled={disabled || !duration}
                  style={{ left: fraction * 100 + "%", top: y + "%" }}
                  onClick={() => seekTo(seconds)}
                />
              );
            })}
        </div>
        <time>{clock(position > 0 ? position : duration)}</time>
      </div>
      {pitch.visible &&
        pitch.chart &&
        (pitch.summary || pitch.chart.markers.length > 0) && (
          <small className="pitch-note">
            {pitch.summary || (
              <span className="timbre-legend">음색 변화 지점</span>
            )}
          </small>
        )}
      {pitch.visible && pitch.unsaved && (
        <small role="alert">
          분석 결과를 저장하지 못했어요. 다음에 다시 분석할 수 있어요.
        </small>
      )}
      {error && <small role="alert">{error}</small>}
    </>
  );
}
