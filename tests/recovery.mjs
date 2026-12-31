import { chromium } from "playwright";
import assert from "node:assert/strict";
import { randomUUID, randomInt } from "node:crypto";
const admin = process.env.TEST_SERVICE_KEY,
  base = process.env.VITE_SUPABASE_URL;
assert(admin && base && process.env.APP_URL);
const email = "practice-" + randomUUID() + "@example.com";
const password = () => String(randomInt(100000, 1000000));
const old = password(),
  next = "0" + password().slice(1);
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
let id;
try {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  p.setDefaultTimeout(12000);
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  const fill = (name, value) => p.locator("[name=" + name + "]").fill(value);
  await p.goto(process.env.APP_URL);
  await click("회원가입");
  await fill("name", "연습실 테스트");
  await fill("email", email);
  await fill("password", old);
  const signup = p.waitForResponse(
    (r) =>
      r.url().startsWith(base + "/auth/v1/signup") &&
      r.request().method() === "POST",
  );
  await click("회원가입");
  const data = await (await signup).json();
  if (data.user?.email === email) id = data.user.id;
  assert(id && data.access_token, data.error_code || "No session");
  const code = await p.locator(".backup code").innerText();
  assert.equal(code.length, 32);
  console.log("Immediate signup ok");
  await click("닫기 (다시 표시되지 않음)");
  await click("설정");
  await click("로그아웃");
  await click("비밀번호를 잊으셨나요?");
  await fill("email", email);
  await fill("code", code);
  await fill("password", next);
  await click("비밀번호 변경");
  await p.getByText(/비밀번호가 변경됐습니다/).waitFor();
  await fill("email", email);
  await fill("password", next);
  await click("로그인");
  await p.getByRole("heading", { name: "내 연습실", exact: true }).waitFor();
  const retry = await p.evaluate(
    async ({ base, email, code, password }) =>
      (
        await fetch(base + "/functions/v1/recover-practice", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, code, password }),
        })
      ).status,
    { base, email, code, password: old },
  );
  assert.equal(retry, 400);
  console.log("Password recovery and replay protection ok");
} finally {
  await browser.close();
  if (id) {
    const { execFileSync } = await import("node:child_process");
    execFileSync("python", ["tests/cleanup.py", id]);
  }
}
