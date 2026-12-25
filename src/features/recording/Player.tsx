import { useEffect, useRef, useState } from "react";
import { LoaderCircle, Download, Pause, Play } from "lucide-react";
import { streamRecording } from "../../services/audio";
import type { Post } from "../../types/studio";
import { PitchView, usePitch } from "./PitchView";
import type { StudioModel } from "../studio/useStudio";
import { PitchMarks } from "./PitchMarks";
export const clock = (s: number) =>
  [Math.floor(s / 60), Math.floor(s % 60)]
    .map((x) => String(x).padStart(2, "0"))
    .join(":");
export function Player({ blob, name }: { blob: Blob; name: string }) {
  const [url, set] = useState("");
  useEffect(() => {
    const u = URL.createObjectURL(blob);
    set(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return (
    <>
      <div className="row">
        <audio controls src={url} />
        <a aria-label="다운로드" download={name} href={url}>
          <Download />
        </a>
      </div>
    </>
  );
}

export async function saveAudio(
  post: Post,
  pageAudio: StudioModel["pageAudio"],
) {
  const blob = await pageAudio.file(post.id);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = (post.title || "음성") + "." + post.path?.split(".").pop();
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export function Remote({
  post,
  model,
  onListen,
  disabled = false,
}: {
  post: Post;
  model: StudioModel;
  onListen: () => void;
  disabled?: boolean;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  const [busy, wait] = useState(false),
    [playing, play] = useState(false),
    [position, seek] = useState(0);
  const [error, warn] = useState("");
  const { pageAudio } = model;
  const pitch = usePitch(post.id, disabled, model.pitches, pageAudio);
  useEffect(() => {
    if (!disabled) return pageAudio.register(post);
  }, [post.id, post.expires, disabled, pageAudio]);
  useEffect(() => {
    if (!disabled) pageAudio.update(post.id, pitch.ready, pitch.visible);
  }, [pageAudio, post.id, post.expires, disabled, pitch.ready, pitch.visible]);
  const [plot, setPlot] = useState<HTMLDivElement | null>(null);
  const stopAt = useRef<number | undefined>(undefined);
  const duration = post.seconds || 0;
  const playhead = useRef<HTMLDivElement>(null);
  const showPlayhead = duration > 0;
  useEffect(() => {
    const line = playhead.current,
      el = audio.current;
    if (!showPlayhead || !playing || !line || !el) return;
    let frame: number;
    const move = () => {
      if (stopAt.current !== undefined && el.currentTime >= stopAt.current) {
        el.pause();
        el.currentTime = stopAt.current;
        stopAt.current = undefined;
      }
      line.style.left = Math.min(100, (100 * el.currentTime) / duration) + "%";
      frame = requestAnimationFrame(move);
    };
    frame = requestAnimationFrame(move);
    return () => cancelAnimationFrame(frame);
  }, [showPlayhead, playing, duration]);
  const dispose = useRef<() => void>(undefined);
  useEffect(() => {
    const element = audio.current!;
    function release() {
      element.pause();
      dispose.current?.();
      dispose.current = undefined;
      element.removeAttribute("src");
      element.load();
    }
    const timer = post.expires
      ? window.setTimeout(release, Date.parse(post.expires) - Date.now())
      : undefined;
    return () => {
      clearTimeout(timer);
      release();
    };
  }, [post.id, post.expires]);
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
  function jump(seconds: number) {
    stopAt.current = undefined;
    const el = audio.current;
    if (el) {
      el.pause();
      if (el.src) el.currentTime = seconds;
    }
    seek(seconds);
  }
  async function toggle(start?: number) {
    const el = audio.current;
    if (!el || busy || disabled) return;
    if (!el.paused && start === undefined) {
      el.pause();
      return;
    }
    if (post.expires && Date.parse(post.expires) <= Date.now()) {
      warn("녹음 보관 기간이 지났어요.");
      return;
    }
    warn("");
    wait(true);
    try {
      if (!el.src) {
        const cached = pageAudio.cached(post.id);
        const stream = !cached && streamRecording(post.id);
        if (stream) {
          pageAudio.streaming(post.id);
          dispose.current = stream.dispose;
          el.src = stream.url;
        } else {
          const file = cached ?? (await pageAudio.file(post.id));
          if (audio.current !== el) return;

          const url = URL.createObjectURL(file);
          dispose.current = () => URL.revokeObjectURL(url);
          el.src = url;
        }
        if ((start ?? position) > 0) el.currentTime = start ?? position;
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
      <div className="deck pitch" ref={pitch.ref}>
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
          onEnded={() => {
            stopAt.current = undefined;
            seek(0);
          }}
        />
        <button
          className="listen"
          aria-label={playing ? "일시정지" : "재생"}
          disabled={busy || disabled}
          onClick={() => {
            stopAt.current = undefined;
            void toggle();
          }}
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
          ref={setPlot}
          style={
            pitch.chart ? { height: pitch.chart.lines.length * 22 } : undefined
          }
        >
          <PitchView
            pitch={pitch}
            progress={duration ? position / duration : 0}
          />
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
            disabled={disabled || !duration}
            value={position}
            onChange={(e) => {
              stopAt.current = undefined;
              if (audio.current?.src)
                audio.current.currentTime = e.target.valueAsNumber;
              seek(e.target.valueAsNumber);
            }}
          />
        </div>
        <time>{clock(position > 0 ? position : duration)}</time>
      </div>
      {pitch.failed && (
        <button onClick={pitch.retry}>음정 다시 불러오기</button>
      )}
      {post.kind === "recording" && plot && !disabled && duration > 0 && (
        <PitchMarks
          key={model.boardFor(post)}
          model={model}
          post={post}
          plot={plot}
          heightAt={pitch.chart?.heightAt ?? (() => 50)}
          position={position}
          jump={jump}
          listen={({ start, end }) => {
            if (busy) return;
            jump(start / 1000);
            stopAt.current = end > start ? end / 1000 : undefined;
            void toggle(start / 1000);
          }}
        />
      )}
      {pitch.unsaved && (
        <small role="alert">
          분석 결과를 저장하지 못했어요. 다음에 다시 분석할 수 있어요.
        </small>
      )}
      {error && <small role="alert">{error}</small>}
    </>
  );
}
