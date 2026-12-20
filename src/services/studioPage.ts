import { Constants } from "../types/database";
import type {
  Member,
  Room,
  RequestRow,
  Post,
  StudioPage,
} from "../types/studio";

// JSON RPCs have no generated row type. Validate each row at the service boundary.
function invalid(): never {
  throw Error("연습실 데이터를 확인할 수 없습니다. 새로고침해 주세요.");
}
function row(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return invalid();
  return Object.fromEntries(Object.entries(value));
}
function text(value: unknown) {
  return typeof value === "string" ? value : invalid();
}
function nullable(value: unknown) {
  return value == null ? null : text(value);
}
function bool(value: unknown) {
  return typeof value === "boolean" ? value : invalid();
}
function number(value: unknown) {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : invalid();
}
function list<T>(value: unknown, parse: (item: unknown) => T): T[] {
  return Array.isArray(value) ? value.map(parse) : invalid();
}
function date(value: unknown) {
  const iso = text(value);
  return Number.isFinite(Date.parse(iso)) ? iso : invalid();
}
function member(value: unknown): Member {
  const m = row(value);
  return {
    id: text(m.id),
    nickname: text(m.nickname),
    teacher: bool(m.teacher),
  };
}
function request(value: unknown): RequestRow {
  const r = row(value);
  return { tutor: text(r.tutor), pupil: text(r.pupil) };
}
function room(value: unknown): Room {
  const r = row(value);
  return {
    ...request(r),
    id: text(r.id),
    accepted_at: date(r.accepted_at),
    pending: number(r.pending),
  };
}
function parseMark(p: Record<string, unknown>): Post["mark"] {
  if (p.start_ms == null) return;
  const start = number(p.start_ms),
    end = number(p.end_ms);
  const rating = nullable(p.rating);
  if (
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    end < start ||
    (rating !== null &&
      rating !== "correct" &&
      rating !== "good" &&
      rating !== "tip")
  )
    return invalid();
  return {
    start,
    end,
    rating,
    tags: list(p.tags ?? [], text),
    target: nullable(p.responds_to),
  };
}
function post(value: unknown): Post {
  const p = row(value);
  const kind = Constants.public.Enums.post_kind.find((k) => k === p.kind);
  if (!kind) return invalid();
  return {
    kind,
    id: text(p.id),
    author: text(p.author),
    room: text(p.room),
    parent: nullable(p.parent),
    path: nullable(p.path),
    title: text(p.title ?? ""),
    body: text(p.body ?? ""),
    seconds: number(p.seconds ?? 0),
    automatic_title: bool(p.automatic_title),
    created: date(p.created),
    expires: p.expires == null ? null : date(p.expires),
    readers: list(p.readers, text),
    boards: list(p.boards ?? [], text),
    posted: date(p.posted ?? p.created),
    starred: bool(p.starred ?? false),
    mark: parseMark(p),
  };
}
export function parseStudioPage(value: unknown): StudioPage {
  const page = row(value);
  return {
    actor: text(page.actor),
    total: number(page.total),
    posts: list(page.posts, post),
    members: list(page.members, member),
    rooms: list(page.rooms, room),
    requests: list(page.requests, request),
    unread: list(page.unread, text),
  };
}
