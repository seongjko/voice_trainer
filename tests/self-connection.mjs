import assert from "node:assert/strict";
import { chromium } from "playwright";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(6000);
  const me = { id: "fixture", nickname: "admin", teacher: false };
  const pair = {
    tutor: me.id,
    pupil: me.id,
    id: "self",
    accepted_at: new Date().toISOString(),
  };
  const data = { members: [me], requests: [], posts: [], pairs: [] };
  await page.route("**/auth/v1/token**", (r) =>
    r.fulfill({
      json: {
        access_token: "fixture",
        refresh_token: "fixture",
        expires_in: 3600,
        user: { id: me.id, email: "admin@vocalog.invalid" },
      },
    }),
  );
  await page.route("**/rest/v1/**", (r) => {
    const req = r.request(),
      key = new URL(req.url()).pathname.split("/").pop();
    if (key === "studio_mode") {
      const { as_teacher } = req.postDataJSON();
      if (typeof as_teacher === "boolean") me.teacher = as_teacher;
      return r.fulfill({ json: true });
    }
    if (key === "practice_self_connection") {
      const { action } = req.postDataJSON();
      if (action === "request") data.requests = [pair];
      if (action === "accept") {
        data.requests = [];
        data.pairs = [pair];
      }
      return r.fulfill({ status: 204 });
    }
    return r.fulfill({ json: data[key] });
  });
  await page.goto(process.env.APP_URL || "http://127.0.0.1:4175");
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.locator("[name=email]").fill("admin");
  await page.locator("[name=password]").fill("fixture");
  for (const label of ["로그인", "선생님 연결", "어드민 선생님", "연결하기"])
    await click(label);
  await page.getByText("수락 대기 중", { exact: true }).waitFor();
  await click("선생님 모드로 전환");
  await page.getByRole("heading", { name: "내 강의실" }).waitFor();
  await page.getByText("1", { exact: true }).waitFor();
  assert.equal(await page.locator(".request-icon").innerText(), "1");
  await page.screenshot({ path: "/tmp/request.png" });
  await click("연결 요청 1");
  await click("수락");
  await click("어드민 학생");
  assert.equal(await page.locator(".request-count").count(), 0);
  await click("닫기");
  assert.equal(await page.locator(".request-icon").innerText(), "");
  data.posts.push({
    id: "practice",
    author: me.id,
    room: me.id,
    created: new Date().toISOString(),
    expires: new Date(Date.now() + 86400000).toISOString(),
    title: "발성 연습",
    seconds: 30,
  });
  await click("새로고침");
  await page.locator(".item").waitFor();
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    assert(
      !/내 녹음|나의 연습|내 연습실|파일 업로드/.test(
        await page.locator("main").innerText(),
      ),
    );
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.screenshot({ path: "/tmp/class" + width + ".png" });
  }
  await page.locator(".item").click();
  await click("피드백 작성");
  await page.locator("textarea").waitFor();
  await click("취소");
  await click("학생 모드로 전환");
  await click("어드민 선생님");
  await page.getByText("연결 해제").waitFor();
  console.log("Admin self-connection UI passed");
} finally {
  await browser.close();
}
