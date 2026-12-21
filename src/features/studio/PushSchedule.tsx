import { useEffect, useState } from "react";
import { Clock3, ChevronDown } from "lucide-react";
import { db } from "../../api";
import type { Tables } from "../../types/database";
import { PUSH_WEEKDAYS } from "../../config";

type Schedule = Omit<Tables<"push_schedules">, "owner">;
const standard: Schedule = {
  weekdays: [1, 2, 3, 4, 5],
  starts: 540,
  ends: 1080,
  first_day: null,
  last_day: null,
};
function time(n: number) {
  return (
    String(Math.floor(n / 60)).padStart(2, "0") +
    ":" +
    String(n % 60).padStart(2, "0")
  );
}
function minutes(value: string) {
  const [hour, minute] = value.split(":").map(Number);
  return hour * 60 + minute;
}
function summary(s: Schedule) {
  const days =
    s.weekdays.join() === standard.weekdays.join()
      ? "월~금"
      : s.weekdays.length === 7
        ? "매일"
        : s.weekdays.map((n) => PUSH_WEEKDAYS[n - 1]).join("·");
  return days + " " + time(s.starts) + " – " + time(s.ends);
}
export function PushSchedule() {
  const [saved, remember] = useState<Schedule>();
  const [draft, set] = useState<Schedule>(standard);
  const [working, wait] = useState(false);
  const [error, warn] = useState("");
  const [notice, tell] = useState("");
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const { data, error } = await db
        .from("push_schedules")
        .select("weekdays,starts,ends,first_day,last_day")
        .abortSignal(controller.signal)
        .maybeSingle();
      if (controller.signal.aborted) return;
      if (error) {
        warn("알림 시간을 불러오지 못했어요.");
        return;
      }
      remember(data ?? standard);
      set(data ?? standard);
    }
    void load();
    return () => controller.abort();
  }, [attempt]);
  function change(update: Partial<Schedule>) {
    set({ ...draft, ...update });
    warn("");
    tell("");
  }
  const invalid = !draft.weekdays.length
    ? "요일을 하나 이상 선택해 주세요."
    : !(draft.starts < draft.ends)
      ? "종료 시간을 시작 시간보다 늦게 선택해 주세요."
      : draft.first_day && draft.last_day && draft.first_day > draft.last_day
        ? "종료일은 시작일과 같거나 이후여야 해요."
        : "";
  async function save() {
    if (!saved || working || invalid) return;
    wait(true);
    warn("");
    tell("");
    const { error } = await db
      .from("push_schedules")
      .upsert(draft, { onConflict: "owner" });
    wait(false);
    if (error) {
      warn("알림 시간을 저장하지 못했어요. 다시 시도해 주세요.");
      return;
    }
    remember(draft);
    tell("모든 기기에 저장했어요.");
  }
  return (
    <details className="push-hours">
      <summary>
        <Clock3 />
        <span>
          알림 시간
          <small>{saved ? summary(saved) : error || "불러오는 중…"}</small>
        </span>
        <ChevronDown />
      </summary>
      {!saved ? (
        error && (
          <button
            onClick={() => {
              warn("");
              retry((n) => n + 1);
            }}
          >
            다시 시도
          </button>
        )
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <fieldset disabled={working}>
            <legend>받을 요일</legend>
            <div className="push-days">
              {PUSH_WEEKDAYS.map((day, i) => {
                const n = i + 1,
                  checked = draft.weekdays.includes(n);
                return (
                  <button
                    key={day}
                    type="button"
                    aria-label={day + "요일"}
                    aria-pressed={checked}
                    onClick={() =>
                      change({
                        weekdays: checked
                          ? draft.weekdays.filter((d) => d !== n)
                          : [...draft.weekdays, n].sort(),
                      })
                    }
                  >
                    {day}
                  </button>
                );
              })}
            </div>
            <div className="push-fields">
              <label>
                시작 시간
                <input
                  type="time"
                  required
                  value={
                    Number.isFinite(draft.starts) ? time(draft.starts) : ""
                  }
                  onChange={(e) => change({ starts: minutes(e.target.value) })}
                />
              </label>
              <label>
                종료 시간
                <input
                  type="time"
                  required
                  value={
                    Number.isFinite(draft.ends) ? time(draft.ends % 1440) : ""
                  }
                  onChange={(e) => {
                    const end = minutes(e.target.value);
                    change({ ends: end === 0 ? 1440 : end });
                  }}
                />
              </label>
            </div>
            <div className="push-fields">
              <label>
                시작일 · 선택
                <input
                  type="date"
                  value={draft.first_day ?? ""}
                  onChange={(e) =>
                    change({ first_day: e.target.value || null })
                  }
                />
              </label>
              <label>
                종료일 · 선택
                <input
                  type="date"
                  value={draft.last_day ?? ""}
                  onChange={(e) => change({ last_day: e.target.value || null })}
                />
              </label>
            </div>
            <small>
              한국 시간 기준 · 대한민국 공휴일과 대체공휴일은 제외해요. 날짜를
              비우면 기간 제한이 없어요.
            </small>
            <small>
              정한 시간 밖에는 푸시를 보내지 않아요. 앱에서 새 소식을 확인할 수
              있어요.
            </small>
            {invalid || error ? (
              <p role="alert">{invalid || error}</p>
            ) : (
              <small role="status">{notice}</small>
            )}
            <div className="between">
              <button type="button" onClick={() => change(standard)}>
                기본값 복원
              </button>
              <button className="primary" disabled={!!invalid}>
                {working ? "저장 중…" : "시간 저장"}
              </button>
            </div>
          </fieldset>
        </form>
      )}
    </details>
  );
}
