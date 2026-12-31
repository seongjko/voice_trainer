// Only emulates pagination and transport. RLS is tested separately in SQL.
export function studioPage(
  { members, posts, requests = [], pairs = [] },
  actor,
  args,
) {
  const { selected, page_number, page_size } = args;
  const roots = posts.filter(
    (p) =>
      !p.parent &&
      (!args.starred_only || p.starred) &&
      (p.room === selected ||
        p.boards?.includes(selected) ||
        (actor.teacher && selected === actor.id)) &&
      (!args.waiting ||
        !posts.some(
          (reply) => reply.parent === p.id && reply.kind === "feedback",
        )),
  );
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
      boards: pairs.some((pair) => pair.id === p.room) ? [p.room] : [],
      peaks: p.path
        ? Array.from({ length: 100 }, (_, i) =>
            Math.floor(
              6 + 75 * Math.abs(Math.sin(i * 0.14) * Math.sin(i * 1.74)),
            ),
          )
        : [],
      readers: [],
      kind: "recording",
      ...p,
    })),
  };
}
