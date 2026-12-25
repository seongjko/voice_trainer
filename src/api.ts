import { parseStudioPage } from "./services/studioPage";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "./types/database";
import type { Member, StudioPage } from "./types/studio";
import { PAGE_SIZE } from "./config";

type Schema = Database["public"];
type Functions = Schema["Functions"];
// pg-meta does not infer nullable function parameters for text-only replies.
type Compose = Omit<Functions["compose"]["Args"], "duration" | "ext"> & {
  duration: number | null;
  ext: string | null;
};
type ClientDB = Omit<Database, "public"> & {
  public: Omit<Schema, "Functions"> & {
    Functions: Omit<Functions, "compose"> & {
      compose: Omit<Functions["compose"], "Args"> & { Args: Compose };
    };
  };
};
export const db = createClient<ClientDB>(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
);

export async function operatorProfile(teacher?: boolean): Promise<Member> {
  const { data, error } = await db.rpc(
    "operator_profile",
    teacher === undefined ? {} : { as_teacher: teacher },
  );
  if (error) throw error;
  if (
    !data ||
    typeof data !== "object" ||
    !("id" in data) ||
    typeof data.id !== "string" ||
    typeof data.teacher !== "boolean" ||
    typeof data.nickname !== "string" ||
    data.canSwitch !== true
  )
    throw Error("프로필을 불러올 수 없습니다.");
  return {
    id: data.id,
    teacher: data.teacher,
    nickname: data.nickname,
    canSwitch: true,
    instructor:
      typeof data.instructor === "string" ? data.instructor : undefined,
  };
}
export async function loadPage(
  selected: string,
  page: number,
  directory: boolean,
  waiting = false,
  starred = false,
): Promise<StudioPage> {
  const { data, error } = await db.rpc("board_page", {
    waiting,
    starred_only: starred,
    selected,
    page_number: page,
    page_size: PAGE_SIZE,
    directory,
  });
  if (error) throw error;
  return parseStudioPage(data);
}
export async function markRead(items: string[]) {
  const { error } = await db.rpc("mark_read", { items });
  if (error) throw error;
}
export async function act(item: string, action: "delete" | "publish") {
  const { error } = await db.rpc("post_action", { item, action });
  if (error) throw error;
}
export async function recoveryCode() {
  const { error, data } = await db.rpc("new_recovery_code");
  if (error) throw error;
  return data;
}
export function message(e: unknown) {
  const s = String(
    e && typeof e === "object" && "message" in e ? e.message : e,
  );
  if (/[가-힣]/.test(s)) return s;
  if (/Invalid login/.test(s)) return "이메일 또는 비밀번호가 맞지 않습니다.";
  if (/confirm/.test(s)) return "이메일에서 가입을 승인해 주세요.";
  if (/rate|seconds/.test(s)) return "잠시 후 다시 시도해 주세요.";
  if (/duplicate|registered/.test(s)) return "이미 등록되어 있습니다.";
  return "요청에 실패했습니다. 연결과 입력 내용을 확인해 주세요.";
}
