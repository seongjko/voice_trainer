import webpush from "npm:web-push@3.6.7";
import { holiday } from "../supabase/functions/send-push/holidays.ts";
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
    Deno.env.set("WEB_PUSH_DISPATCH", "scheduler");
    Deno.env.set("SUPABASE_ANON_KEY", "anon");
    let testing = false;
    let registered = false;
    const original = fetch;
    const rows = [
      "https://fcm.googleapis.com/fcm/send/fixture",
      "https://web.push.apple.com/fixture",
      "https://untrusted.invalid/path",
    ].map((endpoint, i) => ({
      endpoint,
      cutoff: "2026-12-21T18:00:00+09:00",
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
      if (url.startsWith("https://raw.githubusercontent.com/"))
        return new Response(null, { status: 503 });
      if (url.endsWith("push_device")) {
        const headers = new Headers(init?.headers);
        assert.equal(headers.get("apikey"), "anon");
        assert.equal(headers.get("authorization"), "Bearer user");
        assert.deepEqual(JSON.parse(String(init?.body)), {
          operation: "test",
          address: rows[0].endpoint,
          credentials: keys,
        });
        return Response.json(registered);
      }
      if (url.endsWith("claim_push")) return Response.json(rows);
      if (url.endsWith("finish_push")) {
        result = JSON.parse(String(init?.body));
        return new Response(null, { status: 204 });
      }
      const request = new Request(input, init);
      assert.equal(request.headers.get("ttl"), testing ? "60" : "30");
      assert.match(request.headers.get("authorization") ?? "", /^vapid /);
      assert.equal(request.headers.get("content-encoding"), "aes128gcm");
      assert((await request.arrayBuffer()).byteLength > 100);
      providers.push(url);
      return new Response(null, { status: url.includes("apple") ? 410 : 201 });
    };
    try {
      const req = new Request("https://example.com", {
        method: "POST",
        headers: { "x-vocal-push": "scheduler" },
      });
      assert.equal(
        (await dispatch(new Request("https://example.com"))).status,
        403,
      );
      assert(await holiday(Date.parse("2026-03-02T09:00:00+09:00")));
      assert(await holiday(Date.parse("2027-02-09T10:00:00+09:00")));
      assert.equal(
        (await dispatch(req, () => Date.parse("2026-12-21T17:59:30+09:00")))
          .status,
        204,
      );
      assert.deepEqual(
        providers.sort(),
        rows.slice(0, 2).map((r) => r.endpoint),
      );
      assert.deepEqual(result, { sent: ["0"], expired: ["1"], deferred: [] });
      rows[0].cutoff = "2026-12-25T18:00:00+09:00";
      await dispatch(req, () => Date.parse("2026-12-25T09:00:00+09:00"));
      assert.deepEqual(result, {
        sent: [],
        expired: [],
        deferred: ["0", "1", "2"],
      });
      result = undefined;
      await dispatch(req, () => Date.parse("2026-12-25T18:00:00+09:00"));
      assert.equal(providers.length, 2);
      assert.deepEqual(result, {
        sent: [],
        expired: [],
        deferred: ["0", "1", "2"],
      });
      testing = true;
      const test = () =>
        new Request("https://example.com?test=1", {
          method: "POST",
          headers: { authorization: "Bearer user" },
          body: JSON.stringify({ endpoint: rows[0].endpoint, keys }),
        });
      assert.equal((await dispatch(test())).status, 403);
      assert.equal(providers.length, 2);
      registered = true;
      assert.equal(
        (await dispatch(test(), () => Date.parse("2026-12-25T23:00:00+09:00")))
          .status,
        204,
      );
      assert.equal(providers.length, 3);
      assert.equal(providers[2], rows[0].endpoint);
    } finally {
      globalThis.fetch = original;
    }
  },
);
