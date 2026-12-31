import webpush from "npm:web-push@3.6.7";

import { holiday } from "./holidays.ts";
type Job = {
  cutoff: string | null;
  job: string;
  endpoint: string;
  keys: { p256dh: string; auth: string };
  board: string;
  recording: string;
  kind: "recording" | "question" | "feedback";
};
async function deliver(
  row: Job | (Pick<Job, "endpoint" | "keys"> & { kind: "test" }),
  ttl: number,
  vapidDetails: { subject: string; publicKey: string; privateKey: string },
) {
  try {
    const url = new URL(row.endpoint);
    if (
      url.protocol !== "https:" ||
      url.port ||
      url.username ||
      url.password ||
      (![
        "fcm.googleapis.com",
        "updates.push.services.mozilla.com",
        "push.apple.com",
      ].includes(url.hostname) &&
        !url.hostname.endsWith(".push.apple.com"))
    )
      return 400;
    const payload =
      row.kind === "test"
        ? { kind: "test" }
        : { board: row.board, recording: row.recording, kind: row.kind };
    const request = webpush.generateRequestDetails(
      { endpoint: row.endpoint, keys: row.keys },
      JSON.stringify(payload),
      { vapidDetails, TTL: ttl, contentEncoding: "aes128gcm" },
    );
    const response = await fetch(url, {
      method: "POST",
      headers: request.headers,
      body: request.body,
      redirect: "error",
      signal: AbortSignal.timeout(6000),
    });
    await response.body?.cancel();
    return response.status;
  } catch {
    return 503;
  }
}
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

async function testPush(req: Request, vapid: Parameters<typeof deliver>[2]) {
  const reply = (status: number) =>
    new Response(null, { status, headers: cors });
  const authorization = req.headers.get("authorization");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  if (!authorization?.startsWith("Bearer ") || !anon) return reply(403);
  try {
    const input = await req.json();
    const { endpoint, keys } = input;
    if (
      typeof endpoint !== "string" ||
      typeof keys?.auth !== "string" ||
      typeof keys?.p256dh !== "string"
    )
      return reply(400);
    const allowed = await fetch(
      Deno.env.get("SUPABASE_URL") + "/rest/v1/rpc/push_device",
      {
        method: "POST",
        headers: {
          apikey: anon,
          Authorization: authorization,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          operation: "test",
          address: endpoint,
          credentials: keys,
        }),
      },
    );
    if (!allowed.ok || (await allowed.json()) !== true) return reply(403);
    const status = await deliver({ kind: "test", endpoint, keys }, 60, vapid);
    console.info("push test", status);
    if (status === 404 || status === 410) return reply(410);
    return reply(status >= 200 && status < 300 ? 204 : 502);
  } catch {
    return reply(400);
  }
}
export async function dispatch(req: Request, clock: () => number = Date.now) {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const testing =
    req.method === "POST" && new URL(req.url).searchParams.get("test") === "1";
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const token = Deno.env.get("WEB_PUSH_DISPATCH");
  if (
    req.method !== "POST" ||
    !service ||
    !token ||
    (!testing && req.headers.get("x-vocal-push") !== token)
  )
    return new Response(null, { status: 403 });
  const publicKey = Deno.env.get("WEB_PUSH_PUBLIC_KEY"),
    privateKey = Deno.env.get("WEB_PUSH_PRIVATE_KEY"),
    subject = Deno.env.get("WEB_PUSH_SUBJECT");
  if (!publicKey || !privateKey || !subject)
    return new Response(null, { status: 503 });
  if (testing) return testPush(req, { publicKey, privateKey, subject });
  async function rpc(name: string, args: object) {
    const r = await fetch(
      Deno.env.get("SUPABASE_URL") + "/rest/v1/rpc/" + name,
      {
        method: "POST",
        headers: {
          apikey: service!,
          Authorization: "Bearer " + service,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(args),
      },
    );
    if (!r.ok) throw Error("push queue unavailable");
    return r;
  }
  const rows: Job[] = await (await rpc("claim_push", {})).json();
  const eligible = rows.some(
    (row) => row.cutoff && Date.parse(row.cutoff) > clock(),
  );
  const closed = eligible && (await holiday(clock()));
  const deferred: string[] = [],
    sent: string[] = [],
    expired: string[] = [];
  for (let i = 0; i < rows.length; i += 10) {
    await Promise.all(
      rows.slice(i, i + 10).map(async (row) => {
        const remaining = row.cutoff
          ? Math.floor((Date.parse(row.cutoff) - clock()) / 1000)
          : 0;
        if (closed || !Number.isFinite(remaining) || remaining < 1) {
          deferred.push(row.job);
          return;
        }
        const status = await deliver(row, Math.min(remaining, 900), {
          publicKey,
          privateKey,
          subject,
        });
        console.info("push delivery", row.job, status);
        if (status === 410 || status === 404) expired.push(row.job);
        else if (status >= 200 && status < 300) sent.push(row.job);
      }),
    );
  }
  if (sent.length || expired.length || deferred.length)
    await rpc("finish_push", { sent, expired, deferred });
  return new Response(null, { status: 204 });
}
