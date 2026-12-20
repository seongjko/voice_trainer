import { useState, useRef, useEffect } from "react";
import { loadPage, markRead, message, operatorProfile } from "../../api";
import { PAGE_SIZE, POLL_MS } from "../../config";
import type { Member, Post, Room, StudioPage } from "../../types/studio";

export type StudioProps = {
  me: Member;
  initialCode: string;
  initialPage?: StudioPage;
  onMode: (profile: Member) => void;
};
export type StudioModel = ReturnType<typeof useStudio>;

export function useStudio({
  me,
  initialCode,
  onMode,
  initialPage,
}: StudioProps) {
  const [snapshot, update] = useState<StudioPage | undefined>(initialPage);
  const seeded = useRef(!!initialPage);
  const awaitingPreview = useRef(false);
  const [selectedRoomId, setRoom] = useState("");
  const [selectedPostId, selectPost] = useState("");
  const [starred, setStarred] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [loading, setLoading] = useState(!initialPage);
  const [page, setPage] = useState(0);
  const [edit, setEdit] = useState<"" | "new" | "reply">("");
  const [error, warn] = useState("");
  const [invite, show] = useState(false);
  const [choice, choose] = useState("");
  const [busy, wait] = useState(false);
  const [initial, drop] = useState<File>();
  // Only display metadata survives navigation within this mounted profile.
  const pages = useRef(
    new Map<string, { until: number; posts: Post[]; total: number }>(),
  );
  const [preview, showPreview] = useState(false);
  const fetchedAt = useRef(Date.now());
  const sequence = useRef(0);
  const latestRefresh = useRef(refresh);
  latestRefresh.current = refresh;
  const rooms = snapshot?.rooms ?? [];
  const requests = snapshot?.requests ?? [];
  const people = snapshot?.members ?? [me];
  const total = snapshot?.total ?? 0;
  const room = rooms.find((r) => r.id === selectedRoomId) ?? {
    id: me.id,
    tutor: me.id,
    pupil: me.id,
    accepted_at: "",
    pending: 0,
  };
  const aggregate = room.id === me.id && me.teacher;
  const home = room.id === me.id && !me.teacher;
  const teachers = people.filter((p) => p.teacher && p.id !== me.id);
  const names = new Map(people.map((p) => [p.id, p.nickname]));
  const name = (id: string) => names.get(id);
  const peer = (r: Room) => name(me.teacher ? r.pupil : r.tutor);
  const viewers = (post: Post) =>
    rooms.filter((r) => post.boards.includes(r.id));
  const boardFor = (post: Post) =>
    starred
      ? post.room
      : aggregate
        ? (viewers(post)[0]?.id ?? post.room)
        : room.id;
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
      waiting,
      starred,
    ).catch((error) => {
      if (ticket === sequence.current) {
        if (awaitingPreview.current) clearPosts();
        setLoading(false);
      }
      throw error;
    });
    if (ticket !== sequence.current) return;
    awaitingPreview.current = false;
    showPreview(false);
    setLoading(false);
    if (result.actor !== me.id) {
      pages.current.clear();
      update(undefined);
      if (me.canSwitch) onMode(await operatorProfile());
      return;
    }
    if (
      snapshot?.rooms.some((old) => !result.rooms.some((r) => r.id === old.id))
    )
      pages.current.clear();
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
    fetchedAt.current = Date.now();
    update(result);
  }
  function selectStars(next: boolean) {
    if (edit || !home || starred === next) return;
    clearPosts();
    setLoading(true);
    selectPost("");
    setPage(0);
    setStarred(next);
  }
  function selectRoom(id: string, filter = false) {
    if (edit || (room.id === (id || me.id) && waiting === filter)) return;
    setStarred(false);
    setWaiting(filter);
    show(false);
    switchList(id || me.id, 0, filter);
    setRoom(id);
    selectPost("");
    setPage(0);
  }
  function switchList(target: string, next: number, filter = waiting) {
    setLoading(true);
    const cache = pages.current;
    if (!starred && snapshot && !preview && snapshot.posts.length) {
      const key = room.id + "/" + page + "/" + waiting;
      cache.delete(key);
      cache.set(key, {
        until: fetchedAt.current + POLL_MS,
        total,
        posts: snapshot.posts.map((p) => ({
          ...p,
          body: "",
          title: "",
          path: null,
        })),
      });
      if (cache.size > 6) cache.delete(cache.keys().next().value!);
    }
    const hit = !starred && cache.get(target + "/" + next + "/" + filter);
    if (snapshot && hit && hit.until > Date.now()) {
      sequence.current++;
      awaitingPreview.current = true;
      showPreview(true);
      update({ ...snapshot, posts: hit.posts, total: hit.total });
    } else clearPosts();
  }
  function clearPosts() {
    awaitingPreview.current = false;
    showPreview(false);
    sequence.current++;
    update((old) => old && { ...old, posts: [] });
  }
  function navigate(next: number) {
    switchList(room.id, next);
    selectPost("");
    setPage(next);
  }
  function change(task: () => PromiseLike<{ error: unknown }>) {
    wait(true);
    void run(async () => {
      const result = await task();
      if (result.error) throw result.error;
      pages.current.clear();
      choose("");
      await latestRefresh.current();
    }).finally(() => wait(false));
  }
  useEffect(() => {
    const load = () => {
      if (document.hidden) {
        pages.current.clear();
        return;
      }
      void run(refresh);
    };
    if (!seeded.current) load();
    seeded.current = false;
    const timer = setInterval(load, POLL_MS);
    document.addEventListener("visibilitychange", load);
    return () => {
      sequence.current++;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [selectedRoomId, page, invite, waiting, starred]);
  useEffect(() => {
    setEdit("");
    drop(undefined);
    selectPost("");
  }, [room.id]);
  useEffect(() => {
    if (!current && edit === "reply") setEdit("");
  }, [current, edit]);
  useEffect(() => {
    if (!current || preview || document.hidden) return;
    void acknowledge([current, ...thread]);
  }, [snapshot, selectedPostId]);
  function acknowledge(entries: Post[]) {
    const ids = entries.filter(unread).map((p) => p.id);
    if (ids.length)
      void run(async () => {
        const ticket = sequence.current;
        await markRead(ids);
        if (ticket !== sequence.current) return;
        update(
          (previous) =>
            previous && {
              ...previous,
              posts: previous.posts.map((post) =>
                ids.includes(post.id) && !post.readers.includes(me.id)
                  ? { ...post, readers: [...post.readers, me.id] }
                  : post,
              ),
            },
        );
      });
  }
  function done(id?: string) {
    setEdit("");
    drop(undefined);
    if (id) {
      pages.current.clear();

      selectPost(id);
      if ((page || starred) && edit === "new") {
        setStarred(false);
        clearPosts();
        setPage(0);
      } else void run(latestRefresh.current);
    }
  }
  return {
    me,
    aggregate,
    starred,
    selectStars,
    waiting,
    loading,
    boardFor,
    acknowledge,
    invalidate: () => pages.current.clear(),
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
    preview,
    roots,
    threads,
    current,
    thread,

    run,
    refresh: () => latestRefresh.current(),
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
