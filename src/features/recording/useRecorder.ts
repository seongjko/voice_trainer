import { useState, useEffect, useRef } from "react";
import { STOP_RECORDING_BYTES } from "../../config";

type RecorderOptions = {
  prepare: () => void;
  tick: (duration: number) => void;
  warn: (error: string) => void;
  onFile: (file: File) => Promise<void>;
};

export function useRecorder({ prepare, tick, warn, onFile }: RecorderOptions) {
  const [state, record] = useState<"" | "loading" | "recording" | "paused">("");
  const [level, meter] = useState(0);
  const mic = useRef<MediaRecorder | null>(null);
  const singleBlob = useRef(false);
  const stop = useRef(() => {});
  useEffect(() => () => stop.current(), []);
  async function start() {
    document.querySelectorAll("audio").forEach((el) => el.pause());
    prepare();
    warn("");
    record("loading");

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
      // Some embedded browsers return only empty blobs with a timeslice.
      const retry = singleBlob.current;
      const r = new MediaRecorder(
        stream,
        retry ? { audioBitsPerSecond: 128000 } : mimeType ? { mimeType } : {},
      );
      const maxMillis =
        (STOP_RECORDING_BYTES * 8000) / (r.audioBitsPerSecond || 128000);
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
          if (retry && elapsed >= maxMillis) r.stop();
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
        if (!e.data.size) return;
        chunks.push(e.data);
        size += e.data.size;
        if (size > STOP_RECORDING_BYTES && r.state !== "inactive") r.stop();
      };
      r.onstop = () => {
        stop.current();
        record("");
        singleBlob.current = !size;
        if (!size) {
          warn(
            "녹음된 소리가 파일에 담기지 않았어요. 다시 녹음해 주세요. 반복되면 Safari나 Chrome에서 열어 주세요.",
          );
          return;
        }
        const type = chunks[0].type || r.mimeType || mimeType || "";
        void onFile(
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
      if (retry) r.start();
      else r.start(1000);
      tick(0);
      record("recording");
    } catch {
      stop.current();
      record("");
      warn("마이크 권한과 HTTPS 연결, 브라우저 녹음 지원 여부를 확인하세요.");
    }
  }

  function toggle() {
    const r = mic.current!;
    if (state === "paused") {
      r.resume();
      record("recording");
    } else {
      r.pause();
      record("paused");
    }
  }
  function finish() {
    const recorder = mic.current;
    if (recorder && recorder.state !== "inactive") recorder.stop();
  }
  return { state, level, start, toggle, finish };
}
