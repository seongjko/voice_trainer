import webpush from "npm:web-push@3.6.7";
import { dispatch } from "../supabase/functions/send-push/dispatch.ts";
import assert from "node:assert/strict";
Deno.test(
  "queue sends encrypted notifications only to push providers",
  async () => {
    const vapid = webpush.generateVAPIDKeys();
    const device = webpush.generateVAPIDKeys();
    const keys = { p256dh: device.publicKey, auth: "AAAAAAAAAAAAAAAAAAAAAA" };
    Deno.env.set("WEB_PUSH_PUBLIC_KEY", vapid.publicKey);
    Deno.env.set("WEB_PUSH_PRIVATE_KEY", vapid.privateKey);
    Deno.env.set("WEB_PUSH_SUBJECT", "https://example.com");
    Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "fixture");
    Deno.env.set("SUPABASE_URL", "https://db.invalid");
    const original = fetch;
    const rows = [
      "https://fcm.googleapis.com/fcm/send/fixture",
      "https://web.push.apple.com/fixture",
      "https://untrusted.invalid/path",
    ].map((endpoint, i) => ({
      endpoint,
      job: String(i),
      keys,
      kind: "feedback",
      board: "a",
      recording: "b",
    }));
    const providers: string[] = [];
    let result;
    globalThis.fetch = async (input, init) => {
      const url = String(input);
      if (url.endsWith("claim_push")) return Response.json(rows);
      if (url.endsWith("finish_push")) {
        result = JSON.parse(String(init?.body));
        return new Response(null, { status: 204 });
      }
      const request = new Request(input, init);
      assert.match(request.headers.get("authorization") ?? "", /^vapid /);
      assert.equal(request.headers.get("content-encoding"), "aes128gcm");
      assert((await request.arrayBuffer()).byteLength > 100);
      providers.push(url);
      return new Response(null, { status: url.includes("apple") ? 410 : 201 });
    };
    try {
      const req = new Request("https://example.com", {
        method: "POST",
        headers: { authorization: "Bearer fixture" },
      });
      assert.equal(
        (await dispatch(new Request("https://example.com"))).status,
        403,
      );
      assert.equal((await dispatch(req)).status, 204);
      assert.deepEqual(
        providers.sort(),
        rows.slice(0, 2).map((r) => r.endpoint),
      );
      assert.deepEqual(result, { sent: ["0"], expired: ["1"] });
    } finally {
      globalThis.fetch = original;
    }
  },
);
