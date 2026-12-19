import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
  ],
});
try {
  const page = await browser.newPage({ timezoneId: "Asia/Seoul" });
  page.setDefaultTimeout(6000);
  const member = { id: "me", nickname: "연습생", teacher: false };
  const posts = [14, 8, 1].map((day, i) => ({
    id: String(i),
    author: "me",
    room: "me",
    created: new Date(2026, 11, 19 - i, 11, 9).toISOString(),
    expires: new Date(Date.now() + day * 86400000).toISOString(),
    seconds: 45,
    title: "보컬 연습 2026. 12. 19.",
  }));
  await page.route("**/rest/v1/**", (route) => {
    const table = new URL(route.request().url()).pathname.split("/").pop();
    return route.fulfill({
      json: table === "members" ? [member] : table === "posts" ? posts : [],
    });
  });
  await page.route("**/auth/v1/token**", (route) =>
    route.fulfill({
      json: {
        access_token: "local",
        refresh_token: "fixture",
        expires_in: 3600,
        user: { id: "me", user_metadata: member },
      },
    }),
  );
  await page.goto(process.env.APP_URL || "http://127.0.0.1:4175");
  await page.locator("[name=email]").fill("fixture@example.com");
  await page.locator("[name=password]").fill("fixture");
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("로그인");
  await page.locator(".item").first().waitFor();
  for (const width of [1440, 768, 390, 360, 320]) {
    await page.setViewportSize({ width, height: 820 });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    assert(
      !/2026|피드백 0|연습생/.test(
        await page.locator(".item").first().innerText(),
      ),
    );
    await page.screenshot({ path: "/tmp/studio" + width + ".png" });
  }
  const picker = page.waitForEvent("filechooser");
  await click("파일 업로드");
  await (await picker).setFiles([]);
  await click("녹음");
  await page.getByText("일시정지").waitFor();
  await page.waitForTimeout(1400);
  await click("종료");
  await page.locator("audio").waitFor();
  console.log("mobile studio ok");
} finally {
  await browser.close();
}
