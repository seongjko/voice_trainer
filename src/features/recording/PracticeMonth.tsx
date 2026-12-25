import { useEffect, useState, useRef, useId } from "react";
import { Info } from "lucide-react";
import { db } from "../../api";
import { PUSH_WEEKDAYS as weekdays } from "../../config";
import type { StudioModel } from "../studio/useStudio";
import "./practiceMonth.css";

const seoul = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" });

export function PracticeMonth({ model: m }: { model: StudioModel }) {
  const [year, month, today] = seoul.format(new Date()).split("-").map(Number);
  const firstColumn = (new Date(year, month - 1, 1).getDay() + 6) % 7;
  const [counts, setCounts] = useState<number[] | null>();
  const [open, setOpen] = useState(false);
  const help = useRef<HTMLDivElement>(null);
  const id = useId();
  const selected = m.room.id;
  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (!help.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  useEffect(() => {
    const controller = new AbortController();
    void db
      .rpc("practice_month", { selected })
      .abortSignal(controller.signal)
      .then(({ data, error }) => {
        if (controller.signal.aborted) return;
        if (error || !Array.isArray(data)) return setCounts(null);
        const days = Array<number>(new Date(year, month, 0).getDate()).fill(0);
        for (const row of data) days[row.day_number - 1] = row.recordings;
        setCounts(days);
      });
    return () => controller.abort();
  }, [selected, year, month, today, m.total, m.roots[0]?.id]);
  const active = counts?.filter(Boolean).length;
  return (
    <section className="practice-month" aria-label="월간 연습 현황">
      <div className="practice-heading">
        <strong>
          {month}월 {m.home ? "연습 현황" : "공유 연습 현황"}
        </strong>
        <div
          ref={help}
          onKeyDown={(e) => {
            if (e.key === "Escape") setOpen(false);
          }}
        >
          <button
            type="button"
            aria-label="연습 현황 안내"
            aria-expanded={open}
            aria-controls={id}
            onClick={() => setOpen(!open)}
            onBlur={() => setOpen(false)}
          >
            <Info size={15} />
          </button>
          {open && (
            <div id={id} className="practice-hint">
              {active ? (
                <strong>
                  이번 달 {active}일 동안{" "}
                  {m.home ? "연습했어요" : "녹음을 공유했어요"}.
                </strong>
              ) : null}
              하루에 {m.home ? "" : "공유한 "}녹음이 많을수록 초록색이 진해져요.
              <div className="practice-key">
                0개{" "}
                {[0, 1, 2, 3, 4].map((level) => (
                  <i key={level} data-level={level} />
                ))}{" "}
                4개 이상
              </div>
            </div>
          )}
        </div>
      </div>
      {counts === null && <small>연습 현황을 불러오지 못했어요.</small>}
      {counts && (
        <div className="practice-days">
          {weekdays.map((name) => (
            <strong key={name}>{name}</strong>
          ))}
          {counts.map((count, i) => {
            const day = i + 1;
            const label = `${month}월 ${day}일 (${weekdays[(firstColumn + i) % 7]}) · ${day > today ? "예정" : `녹음 ${count}개`}`;
            return (
              <span
                key={day}
                style={
                  i === 0 ? { gridColumnStart: firstColumn + 1 } : undefined
                }
                title={label}
                aria-label={label}
                role="img"
                aria-current={day === today ? "date" : undefined}
                data-level={day > today ? "future" : Math.min(count, 4)}
              >
                {day}
              </span>
            );
          })}
        </div>
      )}
    </section>
  );
}
