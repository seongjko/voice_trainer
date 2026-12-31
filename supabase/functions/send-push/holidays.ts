// https://github.com/hyunbinseo/holidays-kr (MIT, holidays-kr.LICENSE)
const fallback = new Set([
  "2026-01-01",
  "2026-02-16",
  "2026-02-17",
  "2026-02-18",
  "2026-03-01",
  "2026-03-02",
  "2026-05-01",
  "2026-05-05",
  "2026-05-24",
  "2026-05-25",
  "2026-06-03",
  "2026-06-06",
  "2026-07-17",
  "2026-08-15",
  "2026-08-17",
  "2026-09-24",
  "2026-09-25",
  "2026-09-26",
  "2026-10-03",
  "2026-10-05",
  "2026-10-09",
  "2026-12-25",
  "2027-01-01",
  "2027-02-06",
  "2027-02-07",
  "2027-02-08",
  "2027-02-09",
  "2027-03-01",
  "2027-05-01",
  "2027-05-03",
  "2027-05-05",
  "2027-05-13",
  "2027-06-06",
  "2027-07-17",
  "2027-07-19",
  "2027-08-15",
  "2027-08-16",
  "2027-09-14",
  "2027-09-15",
  "2027-09-16",
  "2027-10-03",
  "2027-10-04",
  "2027-10-09",
  "2027-10-11",
  "2027-12-25",
  "2027-12-27",
]);
let cache: { year: string; dates: Set<string>; until: number } | undefined;
export async function holiday(instant: number) {
  const day = new Date(instant + 9 * 3600000).toISOString().slice(0, 10);
  const year = day.slice(0, 4);
  if (!cache || cache.year !== year || cache.until <= instant) {
    try {
      const response = await fetch(
        "https://raw.githubusercontent.com/hyunbinseo/holidays-kr/main/public/" +
          year +
          ".json",
        { signal: AbortSignal.timeout(2500), redirect: "error" },
      );
      if (!response.ok) throw Error();
      const dates = new Set(Object.keys(await response.json()));
      if (
        !dates.has(year + "-01-01") ||
        !dates.has(year + "-12-25") ||
        dates.size < 14
      )
        throw Error();
      cache = { year, dates, until: instant + 3600000 };
    } catch {
      if (cache?.year === year) return cache.dates.has(day);
      if (!fallback.has(year + "-01-01"))
        throw Error("Holiday calendar unavailable");
      return fallback.has(day);
    }
  }
  return cache.dates.has(day);
}
