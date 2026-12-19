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
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  page.on("pageerror", (e) => console.log(e.message));
  page.on("requestfailed", (r) => console.log(r.failure()?.errorText));
  const click = (text) =>
    page.getByRole("button", { name: text, exact: true }).click();
  for (const width of [1440, 390, 768]) {
    await page.setViewportSize({ width, height: 850 });
    await page.goto(process.env.APP_URL || "http://127.0.0.1:5173");
    await page.getByRole("heading", { name: "로그인" }).waitFor();
    await page.screenshot({ path: "/tmp/login" + width + ".png" });
    await click("회원가입");
    await click("선생님");
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await click("로그인");
    await click("비밀번호를 잊으셨나요?");
    await click("로그인");
    console.log("layout", width);
  }
  if (process.env.UI_EMAIL) {
    await page.locator("[name=email]").fill(process.env.UI_EMAIL);
    await page.locator("[name=password]").fill(process.env.UI_PASSWORD);
    await click("로그인");
    await click("녹음 / 파일 업로드");
    await click("녹음 시작");
    await page.waitForTimeout(1600);
    await click("일시정지");
    await click("재개");
    await page.waitForTimeout(1000);
    await click("종료");
    await page.locator("audio").waitFor();
    await page.locator("audio").evaluate((a) => a.play());
    await click("공유하기");
    await click("재생 및 다운로드");
    await page.locator("audio").evaluate((a) => a.play());
    await click("피드백 작성");
    await page.locator("textarea").fill("테스트 피드백");
    await click("공유하기");
    await page.getByText("테스트 피드백").waitFor();
    console.log("audio and feedback ok");
  }
} finally {
  await browser.close();
}
