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
  for (const label of [
    "선생님 모드로 전환",
    "연결 요청 1",
    "수락",
    "어드민 학생",
    "학생 모드로 전환",
    "어드민 선생님",
  ])
    await click(label);
  await page.getByText("연결 해제").waitFor();
  console.log("Admin self-connection UI passed");
} finally {
  await browser.close();
}
