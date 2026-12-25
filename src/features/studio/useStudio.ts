import { PageAudio } from "../../services/pageAudio";
import { useState, useRef, useEffect } from "react";
import { db, loadPage, markRead, message, operatorProfile } from "../../api";
import { PAGE_SIZE, POLL_MS } from "../../config";
import { ListCache, listKey, withReaders } from "./listCache";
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
  const skipLoad = useRef(!!initialPage);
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
  const [pageAudio] = useState(() => new PageAudio());
  const [cache] = useState(() => {
    const cache = new ListCache();
    if (initialPage)
      cache.remember(listKey(me.id, 0, false, false), initialPage);
    return cache;
  });
  const [preview, showPreview] = useState(false);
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
    const key = listKey(selectedRoomId || me.id, page, waiting, starred);
    const directory = invite && !me.teacher;
    const result = await cache
      .request(key + "/" + directory, () =>
        loadPage(selectedRoomId || me.id, page, directory, waiting, starred),
      )
      .catch((error) => {
        if (ticket !== sequence.current) return undefined;
        if (awaitingPreview.current) clearPosts();
        setLoading(false);
        throw error;
      });
    if (!result || ticket !== sequence.current) return;
    awaitingPreview.current = false;
    showPreview(false);
    setLoading(false);
    if (result.actor !== me.id) {
      cache.clear();
      update(undefined);
      if (me.canSwitch) onMode(await operatorProfile());
      return;
    }
    if (
      snapshot?.rooms.some((old) => !result.rooms.some((r) => r.id === old.id))
    )
      cache.clear();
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
    cache.remember(key, result);
    update(result);
  }
  function selectStars(next: boolean) {
    if (edit || !home || starred === next) return;
    switchList(me.id, 0, false, next);
    selectPost("");
    setPage(0);
    setStarred(next);
  }
  function selectRoom(id: string, filter = false) {
    if (edit || (room.id === (id || me.id) && waiting === filter)) return;
    setStarred(false);
    setWaiting(filter);
    show(false);
    switchList(id || me.id, 0, filter, false);
    setRoom(id);
    selectPost("");
    setPage(0);
  }
  function switchList(
    target: string,
    next: number,
    filter = waiting,
    stars = starred,
  ) {
    const hit = cache.read(listKey(target, next, filter, stars));
    warn("");
    skipLoad.current = !!hit && !hit.preview;
    setLoading(!skipLoad.current);
    if (!hit) return clearPosts();
    sequence.current++;
    awaitingPreview.current = hit.preview;
    showPreview(hit.preview);
    update((old) => old && { ...old, posts: hit.posts, total: hit.total });
  }
  function clearPosts() {
    awaitingPreview.current = false;
    showPreview(false);
    sequence.current++;
    update((old) => old && { ...old, posts: [], total: 0 });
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
      cache.clear();
      choose("");
      await latestRefresh.current();
    }).finally(() => wait(false));
  }
  useEffect(() => {
    if (!skipLoad.current && !document.hidden) void run(refresh);
    skipLoad.current = false;
    return () => {
      sequence.current++;
    };
  }, [selectedRoomId, page, invite, waiting, starred]);
  useEffect(() => {
    const load = () => {
      if (document.hidden) {
        sequence.current++;
        cache.clear();
        return;
      }
      void run(latestRefresh.current);
    };
    const timer = setInterval(load, POLL_MS);
    document.addEventListener("visibilitychange", load);
    document.addEventListener("visibilitychange", pageAudio.visibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
      document.removeEventListener("visibilitychange", pageAudio.visibility);
    };
  }, [cache, pageAudio]);
  useEffect(() => {
    setEdit("");
    drop(undefined);
    selectPost("");
  }, [room.id]);
  const pendingPush = useRef<{ board: string; recording: string } | null>(null);
  useEffect(() => {
    let cancelled = false;
    async function follow() {
      const params = new URLSearchParams(location.hash.slice(1));
      const board = params.get("board"),
        recording = params.get("recording");
      if (!board || !recording || edit) return;
      history.replaceState(
        history.state,
        "",
        location.pathname + location.search,
      );
      const { data, error } = await db.rpc("push_position", {
        channel: board,
        recording_id: recording,
      });
      if (cancelled) return;
      if (error || data == null) {
        warn("녹음이 만료되었거나 이 계정에서 열 수 없어요.");
        return;
      }
      const next = Math.floor(data / PAGE_SIZE);
      pendingPush.current = { board, recording };
      cache.clear();
      skipLoad.current = false;
      setLoading(true);
      if (room.id === board && page === next && !waiting && !starred)
        void run(latestRefresh.current);
      else {
        clearPosts();
        setRoom(board);
        setPage(next);
        setStarred(false);
        setWaiting(false);
        show(false);
      }
    }
    void follow();
    window.addEventListener("hashchange", follow);
    return () => {
      cancelled = true;
      window.removeEventListener("hashchange", follow);
    };
  }, [edit, room.id, page, waiting, starred]);
  useEffect(() => {
    const dest = pendingPush.current;
    if (loading || !dest || dest.board !== room.id) return;
    pendingPush.current = null;
    if (roots.some((p) => p.id === dest.recording)) selectPost(dest.recording);
    else warn("알림의 녹음을 찾지 못했어요. 게시판에서 확인해 주세요.");
  }, [snapshot, loading, room.id]);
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
        cache.markRead(ids, me.id);
        if (ticket !== sequence.current) return;
        update(
          (previous) =>
            previous && {
              ...previous,
              posts: withReaders(previous.posts, ids, me.id),
            },
        );
      });
  }
  function done(id?: string) {
    setEdit("");
    drop(undefined);
    if (id) {
      cache.clear();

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
    pitches: cache.pitches,
    pageAudio,
    roots,
    threads,
    current,
    thread,

    run,
    refresh: () => {
      cache.clear();
      return latestRefresh.current();
    },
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
