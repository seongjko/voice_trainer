import { PitchCache } from "../../services/pitch";
import { POLL_MS, RECENT_PAGES } from "../../config";
import type { Post, StudioPage } from "../../types/studio";

export function listKey(
  room: string,
  page: number,
  waiting: boolean,
  starred: boolean,
) {
  return [room, page, waiting, starred].join("/");
}

type List = Pick<StudioPage, "posts" | "total">;

// Only the mounted profile owns these rows. Room membership and the directory
// always come from the most recent server response.
export class ListCache {
  readonly pitches = new PitchCache();
  private rows = new Map<string, List & { until: number }>();
  private pending = new Map<string, Promise<StudioPage>>();

  clear() {
    this.pitches.clear();
    this.rows.clear();
    this.pending.clear();
  }

  remember(key: string, { posts, total }: List) {
    this.rows.delete(key);
    this.rows.set(key, { posts, total, until: Date.now() + POLL_MS });
    if (this.rows.size > RECENT_PAGES)
      this.rows.delete(this.rows.keys().next().value!);
  }

  read(key: string) {
    const entry = this.rows.get(key);
    if (!entry) return;
    const now = Date.now();
    if (entry.posts.some((p) => p.expires && Date.parse(p.expires) <= now)) {
      this.rows.delete(key);
      return;
    }
    this.rows.delete(key);
    this.rows.set(key, entry);
    const preview = entry.until <= now;
    const posts = preview
      ? entry.posts.map((p) => ({ ...p, title: "", body: "", path: null }))
      : entry.posts;
    return { posts, total: entry.total, preview };
  }

  markRead(ids: string[], actor: string) {
    for (const entry of this.rows.values())
      entry.posts = withReaders(entry.posts, ids, actor);
  }

  request(key: string, fetchPage: () => Promise<StudioPage>) {
    const active = this.pending.get(key);
    if (active) return active;
    const request = fetchPage().finally(() => {
      if (this.pending.get(key) === request) this.pending.delete(key);
    });
    this.pending.set(key, request);
    return request;
  }
}

export function withReaders(posts: Post[], ids: string[], actor: string) {
  return posts.map((post) =>
    ids.includes(post.id) && !post.readers.includes(actor)
      ? { ...post, readers: [...post.readers, actor] }
      : post,
  );
}
