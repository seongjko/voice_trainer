const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, apikey, content-type, x-client-info",
  "Cache-Control": "no-store",
};
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers });
  const fail = (status = 400) =>
    Response.json({ ok: false }, { status, headers });
  if (req.method !== "POST") return fail();
  try {
    const { email, code, password } = await req.json();
    if (
      typeof email !== "string" ||
      email.length > 254 ||
      typeof code !== "string" ||
      !/^[a-f0-9]{32}$/.test(code) ||
      typeof password !== "string" ||
      !/^[0-9]{6}$/.test(password)
    )
      return fail();
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const base = Deno.env.get("SUPABASE_URL")!;
    const auth = {
      apikey: key,
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
    };
    const check = await fetch(base + "/rest/v1/rpc/use_recovery_code", {
      method: "POST",
      headers: auth,
      body: JSON.stringify({ login_email: email, token: code }),
    });
    if (!check.ok) return fail(503);
    const id = await check.json();
    if (!id) return fail();
    const update = await fetch(base + "/auth/v1/admin/users/" + id, {
      method: "PUT",
      headers: auth,
      body: JSON.stringify({ password }),
    });
    await update.body?.cancel();
    return update.ok ? Response.json({ ok: true }, { headers }) : fail(503);
  } catch {
    return fail(503);
  }
});
