import { createClient } from "@supabase/supabase-js";
const url = import.meta.env.VITE_SUPABASE_URL,
  key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const db = createClient(url, key);
export type Member = {
  canSwitch?: boolean;
  instructor?: string;
  id: string;
  nickname: string;
  teacher: boolean;
};
export type Room = {
  accepted_at: string;
  id: string;
  tutor: string;
  pupil: string;
};
export type Post = {
  id: string;
  room: string;
  author: string;
  parent: string | null;
  title: string;
  body: string;
  path: string | null;
  seconds: number;
  created: string;
  expires: string | null;
  seen: boolean;
};
export async function rpc(name: string, args = {}) {
  const { data, error } = await db.rpc(name, args);
  if (error) throw error;
  return data;
}
export const act = (item: string, action: string) =>
  rpc("post_action", { item, action });
export function message(e: any) {
  const s = String(e?.message || e);
  if (/[가-힣]/.test(s)) return s;
  if (/Invalid login/.test(s)) return "이메일 또는 비밀번호가 맞지 않습니다.";
  if (/confirm/.test(s)) return "이메일에서 가입을 승인해 주세요.";
  if (/rate|seconds/.test(s)) return "잠시 후 다시 시도해 주세요.";
  if (/duplicate|registered/.test(s)) return "이미 등록되어 있습니다.";
  return "요청에 실패했습니다. 연결과 입력 내용을 확인해 주세요.";
}
export async function upload(
  file: File,
  path: string,
  signal: AbortSignal,
  progress: (n: number) => void,
) {
  const token = (await db.auth.getSession()).data.session?.access_token;
  return new Promise<void>((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("POST", url + "/storage/v1/object/vocals/" + path);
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
    x.timeout = 300000;
    x.onabort = () => reject(Error("업로드를 취소했습니다."));
    signal.throwIfAborted();
    signal.addEventListener("abort", () => x.abort());
    x.send(file);
  });
}
export async function download(id: string) {
  const token = (await db.auth.getSession()).data.session?.access_token;
  const res = await fetch(url + "/functions/v1/vocal-audio?id=" + id, {
    headers: { apikey: key, Authorization: "Bearer " + token },
    cache: "no-store",
  });
  if (!res.ok) throw Error("재생 권한을 확인하세요.");
  return res.blob();
}
