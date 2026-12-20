import { useEffect, useMemo, useRef, useState } from "react";
import { download } from "../../services/audio";
import { WAVE_SAMPLE_RATE } from "../../config";
import {
  loadPitch,
  savePitch,
  saveTimbre,
  type Notes,
} from "../../services/pitch";
import { noteName } from "./pitch";

import { stablePercent } from "./timbre";

function graph(notes: Notes, flags?: number[]) {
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
  const percent = flags ? stablePercent(flags) : null;
  const paths = ["", "", ""];
  let previous = "",
    lastFlag = -1;
  notes.forEach((n, i) => {
    if (n === null) {
      previous = "";
      return;
    }
    const point =
      (((i + 0.5) * 1000) / notes.length).toFixed(1) + " " + yAt(n).toFixed(1);
    const flag = percent === null ? 0 : (flags?.[i] ?? 0);
    if (previous) {
      if (lastFlag !== flag) paths[flag] += "M" + previous;
      paths[flag] += "L" + point;
    }
    lastFlag = previous ? flag : -1;
    previous = point;
  });
  return { paths, percent, lines, showOctaves: intervals * step >= 12 };
}

export function usePitch(id: string, blob?: Blob) {
  const [visible, show] = useState(false);
  const [notes, setNotes] = useState<Notes>();
  const [flags, setFlags] = useState<number[]>();
  const [attempt, retry] = useState(0);
  const [phase, setPhase] = useState<
    "lookup" | "download" | "analysis" | "failed"
  >("lookup");
  const existing = useRef(blob);
  existing.current = blob;
  const [unsaved, setUnsaved] = useState(false);
  useEffect(() => {
    if (!attempt) return;
    const controller = new AbortController();
    const { signal } = controller;
    let worker: Worker | undefined;
    setPhase("lookup");
    async function analyze() {
      const cached = await loadPitch(id, signal);
      signal.throwIfAborted();
      if (cached) {
        setNotes(cached.notes);
        if (cached.flags || !cached.notes.some((n) => n !== null)) {
          setFlags(cached.flags ?? []);
          return;
        }
      }
      setPhase("download");
      const file = existing.current ?? (await download(id, signal));
      signal.throwIfAborted();
      setPhase("analysis");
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
      worker.onmessage = ({
        data,
      }: MessageEvent<{ notes: Notes; flags: number[] }>) => {
        if (signal.aborted) return;
        async function persist() {
          if (!cached) await savePitch(id, data.notes);
          await saveTimbre(id, data.flags);
        }
        void persist().catch(() => setUnsaved(true));
        setNotes(data.notes);
        setFlags(data.flags);
        worker?.terminate();
      };
      worker.onerror = () => {
        setPhase("failed");
        worker?.terminate();
      };
      const samples = buffer.getChannelData(0);
      worker.postMessage(
        { samples, rate: buffer.sampleRate, notes: cached?.notes },
        [samples.buffer],
      );
    }
    void analyze().catch(() => {
      if (!signal.aborted) setPhase("failed");
    });
    return () => {
      controller.abort();
      worker?.terminate();
    };
  }, [id, attempt]);
  const chart = useMemo(() => notes && graph(notes, flags), [notes, flags]);
  const message = notes
    ? "뚜렷한 음을 찾지 못했어요"
    : {
        lookup: "음정 그래프 불러오는 중…",
        download: "첫 분석에 필요한 녹음을 받는 중…",
        analysis: "음정 분석 중…",
        failed: "음정을 불러오지 못했어요. 음정을 다시 눌러 주세요.",
      }[phase];
  function select(next: boolean) {
    if (next && (!attempt || phase === "failed")) retry((n) => n + 1);
    show(next);
  }
  const summary = flags
    ? chart?.percent != null
      ? "음색 안정 구간 " + chart.percent + "%"
      : "음색을 비교할 구간이 짧아요"
    : phase === "failed"
      ? "음색을 불러오지 못했어요. 음정을 다시 눌러 주세요."
      : "음색 분석 중…";
  return { summary, visible, show: select, chart, message, notes, unsaved };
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
        {chart.paths.map(
          (path, i) =>
            path && (
              <path
                key={i}
                d={path}
                fill="none"
                stroke={["var(--muted)", "var(--green)", "var(--hot)"][i]}
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ),
        )}
      </svg>
    </>
  );
}
