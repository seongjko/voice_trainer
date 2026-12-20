import { useEffect, useMemo, useState } from "react";
import { download } from "../../services/audio";
import { WAVE_SAMPLE_RATE } from "../../config";
import { noteName } from "./pitch";

type Notes = (number | null)[];
function graph(notes: Notes) {
  const voiced = notes.filter((n) => n !== null);
  if (!voiced.length) return;
  const low = Math.min(...voiced),
    high = Math.max(...voiced);
  const range = Math.max(6, high - low);
  let path = "";
  notes.forEach((n, i) => {
    if (n === null) return;
    const x = ((i + 0.5) * 1000) / notes.length,
      y = 50 - (80 * (n - (high + low) / 2)) / range;
    path +=
      (notes[i - 1] == null ? "M" : "L") + x.toFixed(1) + " " + y.toFixed(1);
  });
  return { path, low, high };
}

export function usePitch(id: string, blob?: Blob) {
  const [visible, show] = useState(false);
  const [notes, setNotes] = useState<Notes>();
  const [failed, fail] = useState(false);
  useEffect(() => {
    if (!visible || notes) return;
    const controller = new AbortController();
    const { signal } = controller;
    let worker: Worker | undefined;
    fail(false);
    async function analyze() {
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
      worker.onmessage = ({ data }) => {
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
  }, [visible, id, notes, blob]);
  const chart = useMemo(() => notes && graph(notes), [notes]);
  const message = failed
    ? "분석 실패 · 음정을 다시 선택해 주세요"
    : !notes
      ? "음정 분석 중…"
      : !chart
        ? "뚜렷한 음을 찾지 못했어요"
        : "";
  return { visible, show, chart, message, notes };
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
      <div className="pitch-legend">
        <span>최저 {noteName(chart.low)}</span>
        <b>{current != null && progress > 0 ? noteName(current) : "—"}</b>
        <span>최고 {noteName(chart.high)}</span>
      </div>
      <svg
        className="pitch-plot"
        viewBox="0 0 1000 100"
        preserveAspectRatio="none"
        role="img"
        aria-label="시간별 음높이"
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
