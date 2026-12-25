import { useEffect, useState } from "react";
import { db } from "../../api";
import { PUSH_WEEKDAYS as weekdays, RETENTION_DAYS } from "../../config";
import type { StudioModel } from "../studio/useStudio";
import "./practiceMonth.css";

type Entry = { created: string | null };

export function PracticeMonth({ model: m }: { model: StudioModel }) {
  const now = new Date();
  const year = now.getFullYear(),
    month = now.getMonth();
  const firstColumn = (new Date(year, month, 1).getDay() + 6) % 7;
  const start = new Date(year, month, 1).toISOString();
  const end = new Date(year, month + 1, 1).toISOString();
  const [extra, setExtra] = useState<Entry[] | null>();
  const paged = m.total > m.roots.length;
  const pupil = m.room.pupil;
  const home = m.home;
  useEffect(() => {
    if (!paged) return;
    const controller = new AbortController();
    // Only request dates for recordings visible under the existing posts policies.
    async function dates() {
      const entries: Entry[] = [];
      const batch = 500;
      while (!controller.signal.aborted) {
        let query = db
          .from("posts")
          .select("created")
          .eq("author", pupil)
          .eq("kind", "recording")
          .gte("created", start)
          .lt("created", end);
        if (home) query = query.eq("room", pupil);
        const { data, error } = await query
          .order("created")
          .order("id")
          .range(entries.length, entries.length + batch - 1)
          .abortSignal(controller.signal);
        if (controller.signal.aborted) return;
        if (error) return setExtra(null);
        entries.push(...data);
        if (data.length < batch) return setExtra(entries);
      }
    }
    void dates();
    return () => controller.abort();
  }, [paged, pupil, home, start, end, m.total, m.roots[0]?.id]);
  const entries = paged ? extra : m.roots;
  const counts = Array<number>(new Date(year, month + 1, 0).getDate()).fill(0);
  for (const entry of entries ?? []) {
    if (!entry.created) continue;
    const date = new Date(entry.created);
    if (date.getFullYear() === year && date.getMonth() === month && date <= now)
      counts[date.getDate() - 1]++;
  }
  return (
    <section className="practice-month" aria-label="월간 연습 현황">
      <div>
        <strong>
          {month + 1}월 {home ? "연습 현황" : "공유 연습 현황"}
        </strong>
        <b>
          {entries
            ? `${counts.filter(Boolean).length}일 · 녹음 ${counts.reduce((a, b) => a + b, 0)}개`
            : entries === null
              ? "집계 실패"
              : "집계 중…"}
        </b>
      </div>
      {entries && (
        <div className="practice-days">
          {weekdays.map((name) => (
            <strong key={name}>{name}</strong>
          ))}
          {counts.map((count, i) => {
            const day = i + 1;
            const label = `${month + 1}월 ${day}일 (${weekdays[(firstColumn + i) % 7]}) · ${day > now.getDate() ? "예정" : `녹음 ${count}개`}`;
            return (
              <span
                key={day}
                style={
                  i === 0 ? { gridColumnStart: firstColumn + 1 } : undefined
                }
                title={label}
                aria-label={label}
                role="img"
                aria-current={day === now.getDate() ? "date" : undefined}
                data-level={day > now.getDate() ? "future" : Math.min(count, 4)}
              >
                {day}
              </span>
            );
          })}
        </div>
      )}
      <div className="practice-key">
        <small>
          보관 중인 {home ? "" : "공유 "}녹음 기준({RETENTION_DAYS}일)
        </small>
        <small aria-label="하루 녹음 수 0개부터 4개 이상까지">
          0개
          {[0, 1, 2, 3, 4].map((level) => (
            <i key={level} data-level={level} />
          ))}
          4개 이상
        </small>
      </div>
    </section>
  );
}
