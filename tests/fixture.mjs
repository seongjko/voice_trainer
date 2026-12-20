// Only emulates pagination and transport. RLS is tested separately in SQL.
export function studioPage(
  { members, posts, requests = [], pairs = [] },
  actor,
  args,
) {
  const { selected, page_number, page_size } = args;
  const room =
    pairs.find((p) => p.id === selected)?.id ??
    (actor.teacher ? pairs[0]?.id : null) ??
    actor.id;
  const roots = posts.filter((p) => !p.parent && p.room === room);
  const page = roots.slice(
    page_number * page_size,
    (page_number + 1) * page_size,
  );
  return {
    actor: actor.id,
    members,
    rooms: pairs.map((p) => ({ ...p, pending: 0 })),
    requests,
    total: roots.length,
    unread: [],
    posts: [
      ...page,
      ...posts.filter((p) => page.some((root) => root.id === p.parent)),
    ].map((p) => ({
      automatic_title: true,
      readers: [],
      kind: "recording",
      ...p,
    })),
  };
}
