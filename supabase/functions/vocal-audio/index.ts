const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, apikey, content-type, x-client-info, range, x-region, x-recording-id",
  "Access-Control-Max-Age": "600",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  Vary: "X-Recording-Id, Range, Authorization",
  "Access-Control-Expose-Headers":
    "Accept-Ranges, Content-Range, Content-Length, Server-Timing",
  "Cache-Control": "private, no-store",
};
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const deny = () =>
    new Response("Unavailable", { status: 403, headers: cors });
  const start = performance.now();
  const id =
    req.headers.get("x-recording-id") ??
    new URL(req.url).searchParams.get("id");
  const authorization = req.headers.get("authorization");
  if (!id || !authorization || !/^([a-f0-9-]{36})$/.test(id)) return deny();
  const base = Deno.env.get("SUPABASE_URL");
  // Resolve the object name only through the caller's RLS-filtered row.
  const row = await fetch(base + "/rest/v1/posts?select=path&id=eq." + id, {
    headers: { authorization, apikey: Deno.env.get("SUPABASE_ANON_KEY")! },
  });
  if (!row.ok) return deny();
  const path = (await row.json())[0]?.path;
  if (!path || !/^[-a-f0-9]{36}\.[a-z0-9]+$/.test(path)) return deny();
  const checked = performance.now();
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const headers = new Headers({ authorization: "Bearer " + key, apikey: key });
  const range = req.headers.get("range");
  if (range && /^bytes=(?:\d+-\d*|-\d+)$/.test(range))
    headers.set("range", range);
  const audio = await fetch(
    base + "/storage/v1/object/authenticated/vocals/" + path,
    { headers, signal: req.signal },
  );
  if (!audio.ok && audio.status !== 416) return deny();
  const media = new Headers(cors);
  media.set(
    "Server-Timing",
    `permission;dur=${Math.round(checked - start)}, storage;dur=${Math.round(performance.now() - checked)}`,
  );
  media.set("X-Content-Type-Options", "nosniff");
  const bounds = audio.headers.get("content-range");
  if (bounds) media.set("Content-Range", bounds);
  if (audio.status === 416) {
    await audio.body?.cancel();
    return new Response(null, { status: 416, headers: media });
  }
  media.set(
    "Content-Type",
    audio.headers.get("content-type") || "application/octet-stream",
  );
  for (const name of ["accept-ranges", "content-length"]) {
    const value = audio.headers.get(name);
    if (value) media.set(name, value);
  }
  return new Response(audio.body, { status: audio.status, headers: media });
});
