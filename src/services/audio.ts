import { db } from "../api";
import { AUDIO_BUCKET, AUDIO_REGION, UPLOAD_TIMEOUT_MS } from "../config";
const url = import.meta.env.VITE_SUPABASE_URL,
  key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export async function upload(
  file: File,
  path: string,
  signal: AbortSignal,
  progress: (n: number) => void,
) {
  const token = (await db.auth.getSession()).data.session?.access_token;
  return new Promise<void>((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("POST", url + "/storage/v1/object/" + AUDIO_BUCKET + "/" + path);
    x.setRequestHeader("Authorization", "Bearer " + token);
    x.setRequestHeader("apikey", key);
    x.setRequestHeader("Content-Type", file.type);
    x.setRequestHeader("cache-control", "no-cache, no-store");
    x.upload.onprogress = (e) =>
      progress(Math.round((e.loaded / file.size) * 100));
    x.onload = () =>
      x.status < 300 ? resolve() : reject(Error("업로드에 실패했습니다."));
    x.onerror = x.ontimeout = () =>
      reject(Error("네트워크 연결을 확인해 주세요."));
    x.timeout = UPLOAD_TIMEOUT_MS;
    x.onabort = () => reject(Error("업로드를 취소했습니다."));
    signal.throwIfAborted();
    signal.addEventListener("abort", () => x.abort());
    x.send(file);
  });
}
async function audioRequest(id: string) {
  const token = (await db.auth.getSession()).data.session?.access_token;
  if (!token) throw Error("로그인이 필요합니다.");
  return {
    url: url + "/functions/v1/vocal-audio",
    headers: {
      apikey: key,
      Authorization: "Bearer " + token,
      "x-region": AUDIO_REGION,
      "x-recording-id": id,
    },
  };
}

export function streamRecording(id: string, onWave?: (blob: Blob) => void) {
  const worker = navigator.serviceWorker;
  if (
    !worker?.controller ||
    new URL(worker.controller.scriptURL).searchParams.get("audio") !== "1"
  )
    return;
  const path = "/_recording/" + crypto.randomUUID();
  async function respond(event: MessageEvent) {
    if (event.source !== worker.controller || event.data?.path !== path) return;
    if (event.data.blob instanceof Blob) {
      onWave?.(event.data.blob);
      onWave = undefined;
      return;
    }
    const port = event.ports[0];
    try {
      port.postMessage({ ...(await audioRequest(id)), needsWave: !!onWave });
    } catch {
      port.postMessage(null);
    }
  }
  worker.addEventListener("message", respond);
  return {
    url: path,
    dispose: () => worker.removeEventListener("message", respond),
  };
}

export async function download(
  id: string,
  signal?: AbortSignal,
  background = false,
) {
  const { url, headers } = await audioRequest(id);
  const res = await fetch(url, {
    headers,
    cache: "no-store",
    signal,
    priority: background ? "low" : "auto",
  });
  if (!res.ok) throw Error("재생 권한을 확인하세요.");
  return res.blob();
}

export async function composePost(
  room: string,
  title: string,
  body: string,
  reply: string | undefined,
  file: File | undefined,
  duration: number,
  automatic: boolean,
) {
  const fields = { channel: room, heading: title.trim(), memo: body.trim() };
  const ext = file?.name.split(".").pop()?.toLowerCase();
  if (!reply && (!file || !ext)) throw Error("녹음 파일을 선택해 주세요.");
  const { data, error } = reply
    ? await db.rpc("compose", {
        ...fields,
        reply,
        ext: ext ?? null,
        duration: file ? duration : null,
      })
    : await db.rpc("create_recording", {
        ...fields,
        ext: ext!,
        duration,
        automatic,
      });
  if (error) throw error;
  if (file && !data.path) throw Error("업로드 경로를 확인할 수 없습니다.");
  return data;
}
