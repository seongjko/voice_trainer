import { useEffect, useMemo, useState } from "react";
import { download } from "../../services/audio";
import { WAVE_SAMPLE_RATE } from "../../config";
import { loadPitch, savePitch, type Notes } from "../../services/pitch";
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
  return { path, lines, showOctaves: intervals * step >= 12 };
}

export function usePitch(id: string, blob?: Blob) {
  const [visible, show] = useState(false);
  const [notes, setNotes] = useState<Notes>();
  const [attempt, retry] = useState(0);
  const [failed, fail] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  useEffect(() => {
    if (!visible || notes) return;
    const controller = new AbortController();
    const { signal } = controller;
    let worker: Worker | undefined;
    fail(false);
    async function analyze() {
      const cached = await loadPitch(id, signal);
      signal.throwIfAborted();
      if (cached) {
        setNotes(cached);
        return;
      }
      const file = blob ?? (await download(id, signal));
      const bytes = await file.arrayBuffer();
      signal.throwIfAborted();
      const buffer = await new OfflineAudioContext(
        1,
        1,
        WAVE_SAMPLE_RATE,
      ).decodeAudioData(bytes);
      signal.throwIfAborted();
      worker = new Worker(new URL("./pitch.worker.ts", import.meta.url), {
        type: "module",
      });
      worker.onmessage = ({ data }: MessageEvent<Notes>) => {
        if (signal.aborted) return;
        void savePitch(id, data).catch(() => setUnsaved(true));
        setNotes(data);
        worker?.terminate();
      };
      worker.onerror = () => {
        fail(true);
        worker?.terminate();
      };
      const samples = buffer.getChannelData(0);
      worker.postMessage({ samples, rate: buffer.sampleRate }, [
        samples.buffer,
      ]);
    }
    void analyze().catch(() => {
      if (!signal.aborted) fail(true);
    });
    return () => {
      controller.abort();
      worker?.terminate();
    };
  }, [visible, id, notes, blob, attempt]);
  const chart = useMemo(() => notes && graph(notes), [notes]);
  const message = failed
    ? "분석 실패 · 음정을 다시 선택해 주세요"
    : !notes
      ? "음정 분석 중…"
      : !chart
        ? "뚜렷한 음을 찾지 못했어요"
        : "";
  function select(next: boolean) {
    if (next && visible && failed) retry((n) => n + 1);
    show(next);
  }
  return { visible, show: select, chart, message, notes, unsaved };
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
        <div
          key={midi}
          className={
            "pitch-line" +
            (current != null && progress > 0 && Math.round(current) === midi
              ? " active"
              : "")
          }
          style={{ top: y + "%" }}
        >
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
