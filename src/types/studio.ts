import type { Tables } from "./database";
export type Member = Tables<"members"> & {
  canSwitch?: boolean;
  instructor?: string;
};
export type Room = Tables<"pairs"> & { pending: number };
export type RequestRow = Tables<"requests">;
export type Post = Pick<
  Tables<"posts">,
  | "id"
  | "author"
  | "room"
  | "parent"
  | "path"
  | "kind"
  | "expires"
  | "automatic_title"
> & {
  title: string;
  body: string;
  created: string;
  seconds: number;
  readers: string[];
  boards: string[];
  starred: boolean;
  peaks: number[];
  posted: string;
};
export type StudioPage = {
  actor: string;
  members: Member[];
  rooms: Room[];
  requests: RequestRow[];
  posts: Post[];
  total: number;
  unread: string[];
};
