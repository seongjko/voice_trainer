import { AUDIO_PREFETCH_BYTES, AUDIO_PREFETCH_PARALLEL } from "../config";
import type { Post } from "../types/studio";
import { download } from "./audio";

type Item = {
  id: string;
  expires: number;
  visible: boolean;
  ready: boolean;
  attempted: boolean;
  file?: Blob;
  request?: Promise<Blob>;
  controller?: AbortController;
  background?: boolean;
};

// Owned by one studio. Only mounted, authorized players keep a file alive.
export class PageAudio {
  private items = new Map<string, Item>();
  private frame = 0;

  register(post: Post) {
    const item: Item = {
      id: post.id,
      expires: post.expires ? Date.parse(post.expires) : Infinity,
      visible: false,
      ready: false,
      attempted: false,
    };
    this.items.set(item.id, item);
    const release = () => {
      item.controller?.abort();
      item.file = undefined;
      if (this.items.get(item.id) === item) this.items.delete(item.id);
      this.schedule();
    };
    const timer = post.expires
      ? window.setTimeout(release, item.expires - Date.now())
      : undefined;
    return () => {
      clearTimeout(timer);
      release();
    };
  }

  update(id: string, ready: boolean, visible: boolean) {
    const item = this.items.get(id);
    if (!item) return;
    item.ready = ready;
    item.visible = visible;
    this.schedule();
  }

  visibility = () => {
    if (document.hidden) {
      for (const item of this.items.values()) {
        if (item.background) {
          item.attempted = false;
          item.controller?.abort();
        }
      }
    } else this.schedule();
  };

  private schedule() {
    if (!this.items.size) {
      cancelAnimationFrame(this.frame);
      this.frame = 0;
      return;
    }
    if (
      document.hidden ||
      this.frame ||
      [...this.items.values()].some((item) => !item.ready)
    )
      return;
    // Leave a paint between committing the graphs and starting large transfers.
    this.frame = requestAnimationFrame(() => {
      this.frame = requestAnimationFrame(() => {
        this.frame = 0;
        this.pump();
      });
    });
  }

  private pump() {
    const connection = (
      navigator as Navigator & { connection?: { saveData?: boolean } }
    ).connection;
    if (document.hidden || connection?.saveData) return;
    const items = [...this.items.values()];
    if (items.some((item) => !item.ready)) return;
    let slots =
      AUDIO_PREFETCH_PARALLEL - items.filter((item) => item.request).length;
    const used = items.reduce((n, item) => n + (item.file?.size ?? 0), 0);
    for (const item of items.sort(
      (a, b) => Number(b.visible) - Number(a.visible),
    )) {
      if (slots <= 0) break;
      if (
        item.attempted ||
        item.request ||
        item.file ||
        item.expires <= Date.now()
      )
        continue;
      if (!item.visible && used >= AUDIO_PREFETCH_BYTES) break;
      slots--;
      void this.fetch(item, true).catch(() => {}); // Playback can still use Range.
    }
  }

  private fetch(item: Item, background: boolean) {
    item.attempted = true;
    const controller = new AbortController();
    item.controller = controller;
    item.background = background;
    item.request = download(item.id, controller.signal, background)
      .then((file) => {
        controller.signal.throwIfAborted();
        if (item.expires <= Date.now() || this.items.get(item.id) !== item)
          throw Error("녹음에 접근할 수 없어요.");
        const files = [...this.items.values()];
        let size = files.reduce(
          (n, other) => n + (other.file?.size ?? 0),
          file.size,
        );
        for (const other of files) {
          if (size <= AUDIO_PREFETCH_BYTES) break;
          if (other.visible || !other.file) continue;
          size -= other.file.size;
          other.file = undefined;
        }
        if (size <= AUDIO_PREFETCH_BYTES) item.file = file;
        return file;
      })
      .finally(() => {
        item.request = undefined;
        item.controller = undefined;
        item.background = undefined;
        this.schedule();
      });
    return item.request;
  }

  cached(id: string) {
    const item = this.items.get(id);
    return item && item.expires > Date.now() ? item.file : undefined;
  }

  // Analysis, explicit download and non-streaming playback share one transfer.
  async file(id: string) {
    const item = this.items.get(id);
    if (!item || item.expires <= Date.now())
      throw Error("녹음에 접근할 수 없어요.");
    item.background = undefined;
    return item.file ?? item.request ?? this.fetch(item, false);
  }

  streaming(id: string) {
    const item = this.items.get(id);
    if (!item) return;
    item.attempted = true;
    if (item.background) item.controller?.abort();
  }
}
