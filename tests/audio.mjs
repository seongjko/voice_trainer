import assert from "node:assert/strict";

let handle;
globalThis.Deno = {
  serve(handler) {
    handle = handler;
  },
  env: {
    get: (key) =>
      key === "SUPABASE_URL" ? "https://fixture.invalid" : "fixture",
  },
};
await import("../supabase/functions/vocal-audio/index.ts");
const id = "12345678-1234-1234-1234-123456789abc";
const request = (range) =>
  handle(
    new Request("https://fixture.invalid/?id=" + id, {
      headers: { authorization: "Bearer user", ...(range && { range }) },
    }),
  );
let allowed = true;
let reads = 0;
globalThis.fetch = async (url, { headers }) => {
  if (url.includes("/rest/v1/posts")) {
    assert.equal(headers.authorization, "Bearer user");
    return Response.json(allowed ? [{ path: id + ".wav" }] : []);
  }
  reads++;
  assert(url.endsWith("/vocals/" + id + ".wav"));
  const range = headers.get("range");
  if (!range) return new Response("abcd");
  if (range === "bytes=4-")
    return new Response(null, {
      status: 416,
      headers: { "Content-Range": "bytes */4" },
    });
  assert.equal(range, "bytes=2-3");
  return new Response("cd", {
    status: 206,
    headers: {
      "Content-Range": "bytes 2-3/4",
      "Accept-Ranges": "bytes",
      "Content-Length": "2",
    },
  });
};
assert.equal(await (await request()).text(), "abcd");
const part = await request("bytes=2-3");
assert.equal(part.status, 206);
assert.equal(part.headers.get("content-range"), "bytes 2-3/4");
assert.equal(part.headers.get("content-length"), "2");
assert.equal(part.headers.get("accept-ranges"), "bytes");
assert.equal(part.headers.get("cache-control"), "private, no-store");
assert.equal(await part.text(), "cd");
assert.equal((await request("bytes=4-")).status, 416);
allowed = false;
assert.equal((await request("bytes=2-3")).status, 403);
assert.equal(reads, 3);
console.log("audio range and permissions ok");
