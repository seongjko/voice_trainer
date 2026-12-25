export const ADMIN_ALIAS = "admin";
export const ADMIN_EMAIL = "admin@vocalog.invalid";
export const PAGE_SIZE = 20;
export const RECENT_PAGES = 6;
export const AUDIO_PREFETCH_PARALLEL = 2;
export const AUDIO_PREFETCH_BYTES = 128 * 1024 ** 2;
export const POLL_MS = 30_000;
export const DAY_MS = 86_400_000;
export const RETENTION_DAYS = 14;
export const MAX_FILE_MIB = 50;
export const MAX_BYTES = MAX_FILE_MIB * 1024 ** 2;
// Reserve space for the final MediaRecorder chunk.
export const STOP_RECORDING_BYTES = MAX_BYTES - 1024 ** 2;
export const UPLOAD_TIMEOUT_MS = 300_000;
// Run authorization and storage reads next to the Supabase project.
export const AUDIO_REGION = import.meta.env.VITE_SUPABASE_REGION || "eu-west-1";
export const AUDIO_BUCKET = "vocals";
export const WAVE_SAMPLE_RATE = 12_000;
export const MARK_RATINGS = {
  correct: "교정 필요",
  good: "잘했어요",
  tip: "참고",
} as const;
export const MARK_PLAYBACK = { min: 1, max: 5, initial: 2 };
export const PUSH_WEEKDAYS = ["월", "화", "수", "목", "금", "토", "일"];
