import { useState, useRef, useEffect } from "react";
import { loadPage, markRead, message, operatorProfile } from "../../api";
import { PAGE_SIZE, POLL_MS } from "../../config";
import type { Member, Post, Room, StudioPage } from "../../types/studio";

export type StudioProps = {
  me: Member;
  initialCode: string;
  onMode: (profile: Member) => void;
};
export type StudioModel = ReturnType<typeof useStudio>;

export function useStudio({ me, initialCode, onMode }: StudioProps) {
  const [snapshot, update] = useState<StudioPage>();
  const [selectedRoomId, setRoom] = useState("");
  const [selectedPostId, selectPost] = useState("");
  const [page, setPage] = useState(0);
  const [edit, setEdit] = useState<"" | "new" | "reply">("");
  const [error, warn] = useState("");
  const [invite, show] = useState(false);
  const [choice, choose] = useState("");
  const [busy, wait] = useState(false);
  const [initial, drop] = useState<File>();
  const sequence = useRef(0);
  const rooms = snapshot?.rooms ?? [];
  const requests = snapshot?.requests ?? [];
  const people = snapshot?.members ?? [me];
  const total = snapshot?.total ?? 0;
  const room = rooms.find((r) => r.id === selectedRoomId) ??
    (me.teacher ? rooms[0] : undefined) ?? {
      id: me.id,
      tutor: me.id,
      pupil: me.id,
      accepted_at: "",
      pending: 0,
    };
  const home = room.id === me.id;
  const teachers = people.filter((p) => p.teacher && p.id !== me.id);
  const names = new Map(people.map((p) => [p.id, p.nickname]));
  const name = (id: string) => names.get(id);
  const peer = (r: Room) => name(me.teacher ? r.pupil : r.tutor);
  const viewers = (post: Post) =>
    rooms.filter(
      (r) =>
        r.pupil === post.room &&
        Date.parse(r.accepted_at) <= Date.parse(post.created),
    );
  const unread = (post: Post) =>
    post.author !== me.id && !post.readers.includes(me.id);
  const unreadRooms = new Set(snapshot?.unread);
  const posts = snapshot?.posts ?? [];
  const roots = posts.filter((p) => p.kind === "recording");
  const threads = new Map<string, Post[]>();
  for (const post of posts) {
    if (!post.parent) continue;
    const replies = threads.get(post.parent) ?? [];
    replies.push(post);
    threads.set(post.parent, replies);
  }
  const current = roots.find((p) => p.id === selectedPostId);
  const thread = threads.get(selectedPostId)?.slice().reverse() ?? [];
  const answered = new Set(
    posts.filter((p) => p.kind === "feedback").map((p) => p.parent),
  );

  async function run(work: () => Promise<unknown>) {
    try {
      warn("");
      await work();
    } catch (e) {
      warn(message(e));
    }
  }
  // Only the newest request may publish a snapshot. A previous page or room
  // can still be in flight when the user switches context.
  async function refresh() {
    const ticket = ++sequence.current;
    const result = await loadPage(
      selectedRoomId || me.id,
      page,
      invite && !me.teacher,
    );
    if (ticket !== sequence.current) return;
    if (result.actor !== me.id) {
      if (me.canSwitch) onMode(await operatorProfile());
      return;
    }
    if (
      selectedRoomId &&
      !result.rooms.some((link) => link.id === selectedRoomId)
    ) {
      setEdit("");
      selectPost("");
      setRoom("");
      setPage(0);
      update(undefined);
      return;
    }
    if (page > 0 && page * PAGE_SIZE >= result.total) {
      navigate(page - 1);
      return;
    }
    update(result);
  }
  function selectRoom(id: string) {
    if (edit || room.id === (id || me.id)) return;
    clearPosts();
    setRoom(id);
    selectPost("");
    setPage(0);
  }
  function clearPosts() {
    sequence.current++;
    update((old) => old && { ...old, posts: [] });
  }
  function navigate(next: number) {
    clearPosts();
    selectPost("");
    setPage(next);
  }
  function change(task: () => PromiseLike<{ error: unknown }>) {
    wait(true);
    void run(async () => {
      const result = await task();
      if (result.error) throw result.error;
      choose("");
      await refresh();
    }).finally(() => wait(false));
  }
  useEffect(() => {
    const load = () => {
      if (!document.hidden) void run(refresh);
    };
    load();
    const timer = setInterval(load, POLL_MS);
    document.addEventListener("visibilitychange", load);
    return () => {
      sequence.current++;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [selectedRoomId, page, invite]);
  useEffect(() => {
    setEdit("");
    drop(undefined);
    selectPost("");
  }, [room.id]);
  useEffect(() => {
    if (!current && edit === "reply") setEdit("");
  }, [current, edit]);
  useEffect(() => {
    if (!current) return;
    const ids = [current, ...thread].filter(unread).map((p) => p.id);
    if (ids.length)
      void run(async () => {
        const ticket = sequence.current;
        await markRead(ids);
        if (ticket === sequence.current) await refresh();
      });
  }, [snapshot, selectedPostId]);
  function done(id?: string) {
    setEdit("");
    drop(undefined);
    if (id) {
      selectPost(id);
      if (page && edit === "new") {
        clearPosts();
        setPage(0);
      } else void run(refresh);
    }
  }
  return {
    me,
    initialCode,
    onMode,
    rooms,
    requests,
    room,
    home,
    teachers,
    name,
    peer,
    viewers,
    unread,
    unreadRooms,
    roots,
    threads,
    current,
    thread,
    answered,
    run,
    refresh,
    selectRoom,
    selectPost,
    navigate,
    change,
    done,
    edit,
    setEdit,
    error,
    invite,
    show,
    choice,
    choose,
    busy,
    wait,
    initial,
    drop,
    page,
    total,
  };
}
