import { useEffect, useMemo, useRef, useState } from "react";
import type { PageAudio } from "../../services/pageAudio";
import { WAVE_SAMPLE_RATE } from "../../config";
import { type PitchCache, savePitch, type Notes } from "../../services/pitch";
import { noteName } from "./pitch";

function graph(notes: Notes) {
  const voiced = notes.filter((n) => n !== null);
  if (!voiced.length) return;
  const low = Math.floor(Math.min(...voiced)),
    high = Math.ceil(Math.max(...voiced));
  const step = Math.max(1, Math.ceil((high - low) / 12));
  const intervals = Math.max(4, Math.ceil((high - low) / step));
  const top = high + Math.floor((intervals * step - (high - low)) / 2);
  const yAt = (midi: number) =>
    (100 * (top + 0.5 * step - midi)) / ((intervals + 1) * step);
  const lines = Array.from({ length: intervals + 1 }, (_, i) => {
    const midi = top - i * step;
    return { midi, y: yAt(midi) };
  });
  let path = "";
  notes.forEach((n, i) => {
    if (n === null) return;
    const x = ((i + 0.5) * 1000) / notes.length,
      y = yAt(n);
    path +=
      (notes[i - 1] == null ? "M" : "L") + x.toFixed(1) + " " + y.toFixed(1);
  });
  function heightAt(fraction: number) {
    // The plot joins the centres of adjacent voiced frames.
    const x = Math.max(
      0,
      Math.min(notes.length - 1, fraction * notes.length - 0.5),
    );
    const a = notes[Math.floor(x)],
      b = notes[Math.ceil(x)];
    if (a == null || b == null) {
      const nearest = notes[Math.round(x)];
      return nearest == null ? 50 : yAt(nearest);
    }
    return yAt(a + (b - a) * (x - Math.floor(x)));
  }
  return { path, lines, heightAt, showOctaves: intervals * step >= 12 };
}

// Only one recording is decoded at a time, even on long lists.
let queue = Promise.resolve();
function compute(file: Blob, signal: AbortSignal) {
  return file.arrayBuffer().then(async (bytes) => {
    signal.throwIfAborted();
    const buffer = await new OfflineAudioContext(
      1,
      1,
      WAVE_SAMPLE_RATE,
    ).decodeAudioData(bytes);
    signal.throwIfAborted();
    return new Promise<Notes>((resolve, reject) => {
      const worker = new Worker(new URL("./pitch.worker.ts", import.meta.url), {
        type: "module",
      });
      function abort() {
        worker.terminate();
        reject(signal.reason);
      }
      signal.addEventListener("abort", abort, { once: true });
      function finish() {
        signal.removeEventListener("abort", abort);
        worker.terminate();
      }
      worker.onmessage = ({ data }: MessageEvent<Notes>) => {
        finish();
        resolve(data);
      };
      worker.onerror = () => {
        finish();
        reject(Error("분석 오류"));
      };
      const samples = buffer.getChannelData(0);
      worker.postMessage({ samples, rate: buffer.sampleRate }, [
        samples.buffer,
      ]);
    });
  });
}
export function usePitch(
  id: string,
  disabled: boolean,
  cache: PitchCache,
  audio: PageAudio,
) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, show] = useState(false);
  const [notes, setNotes] = useState<Notes>();

  const [failed, fail] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  const [pending, setPending] = useState(false);
  useEffect(() => {
    if (disabled || !ref.current) return;
    const observer = new IntersectionObserver(([entry]) =>
      show(entry.isIntersecting),
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [disabled]);
  useEffect(() => {
    if (disabled || notes || failed || pending) return;
    let active = true;
    void cache.get(id).then(
      (cached) => {
        if (!active) return;
        if (cached) setNotes(cached);
        else setPending(true);
      },
      () => {
        if (active) fail(true);
      },
    );
    return () => {
      active = false;
    };
  }, [id, disabled, cache, notes, failed, pending]);

  useEffect(() => {
    if (!visible || disabled || !pending || notes || failed) return;
    const controller = new AbortController();
    const { signal } = controller;
    // Show the other saved charts before fetching a missing chart's source.
    const painted = new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    const task = queue.then(async () => {
      await painted;
      signal.throwIfAborted();
      const file = await audio.file(id);
      signal.throwIfAborted();
      const data = await compute(file, signal);
      signal.throwIfAborted();
      setNotes(data);
      void savePitch(id, data).catch(() => setUnsaved(true));
    });
    queue = task.catch(() => {
      if (!signal.aborted) fail(true);
    });
    return () => controller.abort();
  }, [id, visible, disabled, notes, failed, pending, audio]);
  const chart = useMemo(() => notes && graph(notes), [notes]);
  const message = notes
    ? "뚜렷한 음을 찾지 못했어요"
    : failed
      ? "음정을 불러오지 못했어요."
      : pending
        ? "음정 분석 중…"
        : "음정 그래프 불러오는 중…";
  return {
    ref,
    ready: !!notes || pending || failed,
    visible,
    chart,
    message,
    notes,
    unsaved,
    failed,
    retry() {
      fail(false);
      setPending(false);
    },
  };
}

export function PitchView({
  pitch,
  progress,
}: {
  pitch: ReturnType<typeof usePitch>;
  progress: number;
}) {
  const { notes, chart, message } = pitch;
  if (!chart || !notes) return <small role="status">{message}</small>;
  const current = notes[Math.floor(progress * notes.length)];
  return (
    <>
      {chart.lines.map(({ midi, y }) => (
        <div key={midi} className="pitch-line" style={{ top: y + "%" }}>
          <span>
            {noteName(midi)}
            {chart.showOctaves && <sub>{Math.floor(midi / 12) - 2}</sub>}
          </span>
        </div>
      ))}
      <svg
        className="pitch-plot"
        viewBox="0 0 1000 100"
        preserveAspectRatio="none"
        role="img"
        aria-label={
          current != null && progress > 0
            ? "현재 음정 " + noteName(current)
            : "시간별 음높이"
        }
      >
        <path
          d={chart.path}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </svg>
    </>
  );
}
