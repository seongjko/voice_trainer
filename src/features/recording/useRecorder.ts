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
        if (size > STOP_RECORDING_BYTES && r.state !== "inactive") r.stop();
      };
      r.onstop = () => {
        stop.current();
        record("");
        const type = chunks[0]?.type || r.mimeType;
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
      r.start(1000);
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
