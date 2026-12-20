import { db } from "../api";

export type Notes = (number | null)[];

export async function loadPitch(recording: string, signal: AbortSignal) {
  const { data, error } = await db
    .from("recording_pitch")
    .select("cents,recording_timbre(flags)")
    .eq("recording", recording)
    .abortSignal(signal)
    .maybeSingle();
  if (error) throw error;
  if (!data) return;
  return {
    notes: data.cents.map((value) => (value === 0 ? null : value / 100)),
    flags: data.recording_timbre?.flags,
  };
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

export async function saveTimbre(recording: string, flags: number[]) {
  const { error } = await db
    .from("recording_timbre")
    .upsert(
      { recording, flags },
      { onConflict: "recording", ignoreDuplicates: true },
    );
  if (error) throw error;
}
