import webpush from "npm:web-push@3.6.7";

type Job = {
  job: string;
  endpoint: string;
  keys: { p256dh: string; auth: string };
  board: string;
  recording: string;
  kind: "recording" | "question" | "feedback";
};
async function deliver(
  row: Job,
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
    const { board, recording, kind } = row;
    const request = webpush.generateRequestDetails(
      { endpoint: row.endpoint, keys: row.keys },
      JSON.stringify({ board, recording, kind }),
      { vapidDetails, TTL: 900, contentEncoding: "aes128gcm" },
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
export async function dispatch(req: Request) {
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (
    req.method !== "POST" ||
    !service ||
    req.headers.get("authorization") !== "Bearer " + service
  )
    return new Response(null, { status: 403 });
  const publicKey = Deno.env.get("WEB_PUSH_PUBLIC_KEY"),
    privateKey = Deno.env.get("WEB_PUSH_PRIVATE_KEY"),
    subject = Deno.env.get("WEB_PUSH_SUBJECT");
  if (!publicKey || !privateKey || !subject)
    return new Response(null, { status: 503 });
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
  const sent: string[] = [],
    expired: string[] = [];
  for (let i = 0; i < rows.length; i += 10) {
    await Promise.all(
      rows.slice(i, i + 10).map(async (row) => {
        const status = await deliver(row, { publicKey, privateKey, subject });
        if (status === 410 || status === 404) expired.push(row.job);
        else if (status >= 200 && status < 300) sent.push(row.job);
      }),
    );
  }
  if (sent.length || expired.length)
    await rpc("finish_push", { sent, expired });
  return new Response(null, { status: 204 });
}
