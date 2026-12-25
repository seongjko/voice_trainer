import { db } from "../api";
import { PAGE_SIZE, POLL_MS, RECENT_PAGES } from "../config";

export type Notes = (number | null)[];

async function loadPitch(ids: string[]) {
  const { data, error } = await db
    .from("recording_pitch")
    .select("recording,cents")
    .in("recording", ids);
  if (error) throw error;
  return new Map(
    data.map(({ recording, cents }) => [
      recording,
      cents.map((value) => (value === 0 ? null : value / 100)),
    ]),
  );
}

// Players mounted in the same render share one request per page of IDs.
export class PitchCache {
  private rows = new Map<
    string,
    { result: Promise<Notes | undefined>; until: number }
  >();
  private batch?: { ids: string[]; request: ReturnType<typeof loadPitch> };

  clear() {
    this.rows.clear();
    this.batch = undefined;
  }

  get(id: string) {
    const hit = this.rows.get(id);
    if (hit && hit.until > Date.now()) return hit.result;
    if (!this.batch || this.batch.ids.length >= PAGE_SIZE) {
      const ids: string[] = [];
      const request = Promise.resolve().then(() => {
        if (this.batch?.ids === ids) this.batch = undefined;
        return loadPitch(ids);
      });
      this.batch = { ids, request };
    }
    this.batch.ids.push(id);
    const result = this.batch.request.then((rows) => rows.get(id));
    this.rows.set(id, { result, until: Date.now() + POLL_MS });
    if (this.rows.size > RECENT_PAGES * PAGE_SIZE)
      this.rows.delete(this.rows.keys().next().value!);
    // Retry missing or failed lookups on the next visit.
    const forget = () => {
      if (this.rows.get(id)?.result === result) this.rows.delete(id);
    };
    void result.then((notes) => {
      if (!notes) forget();
    }, forget);
    return result;
  }
}

export async function savePitch(recording: string, notes: Notes) {
  const cents = notes.map((note) =>
    note === null ? 0 : Math.round(note * 100),
  );
  const { error } = await db
    .from("recording_pitch")
    .upsert(
      { recording, cents },
      { onConflict: "recording", ignoreDuplicates: true },
    );
  if (error) throw error;
}
