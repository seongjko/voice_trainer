import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME || (process.env.CI ? undefined : "/usr/bin/chromium"),
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
  ],
});
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(process.env.UI_EMAIL ? 22000 : 10000);
  page.on("pageerror", (e) => console.log(e.message));
  page.on("requestfailed", (r) => console.log(r.failure()?.errorText));
  const click = (text) =>
    page.getByRole("button", { name: text, exact: true }).click();
  for (const width of [1440, 390, 768]) {
    await page.setViewportSize({ width, height: 850 });
    await page.goto(process.env.APP_URL || "http://127.0.0.1:5173");
    await page.getByRole("heading", { name: "로그인" }).waitFor();
    await page.screenshot({ path: "/tmp/login" + width + ".png" });
    const password = page.locator("[name=password]");
    assert.equal(await password.getAttribute("inputmode"), "numeric");
    await click("문자 키보드");
    await password.fill("old-password");
    assert(await password.evaluate((el) => el.checkValidity()));
    await click("회원가입");
    for (const value of ["12345", "abcd12", "012345"]) {
      await password.fill(value);
      assert.equal(
        await password.evaluate((el) => el.checkValidity()),
        value === "012345",
      );
    }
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
    await page.getByRole("heading", { name: "내 강의실" }).waitFor();
    assert.equal(
      await page.getByRole("button", { name: "녹음", exact: true }).count(),
      0,
    );
    if (process.env.PUPIL_EMAIL) {
      const pupil = await browser.newPage({
        viewport: { width: 390, height: 844 },
      });
      pupil.setDefaultTimeout(15000);
      await pupil.goto(process.env.APP_URL || "http://127.0.0.1:5173");
      await pupil.locator("[name=email]").fill(process.env.PUPIL_EMAIL);
      await pupil.locator("[name=password]").fill(process.env.PUPIL_PASSWORD);
      const press = (name) =>
        pupil.getByRole("button", { name, exact: true }).click();
      await press("로그인");
      await press("녹음");
      await pupil.waitForTimeout(1600);
      await press("일시정지");
      await press("재개");
      await pupil.waitForTimeout(1000);
      await press("종료");
      await pupil.locator("audio").waitFor();
      await pupil.locator("audio").evaluate((a) => a.play());
      await press("저장하기");
      await press("재생");
      await pupil.getByRole("button", { name: "일시정지" }).waitFor();
      await pupil.getByLabel("개인 메모 작성").fill("테스트 피드백");
      await press("메모 저장");
      await pupil.locator(".reply").getByText("테스트 피드백").waitFor();
      console.log("audio and feedback ok");
      await press("선생님 연결");
      await press("테스트0 선생님");
      await press("연결하기");
      await pupil.getByText("수락 대기 중").waitFor();
      await page.bringToFront();
      await page.getByRole("button", { name: /연결 요청/ }).click();
      await page
        .locator(".contact")
        .filter({ hasText: "테스트2" })
        .getByText("수락", { exact: true })
        .click();
      await page
        .getByRole("button", { name: "테스트2", exact: true })
        .waitFor();
      await pupil.bringToFront();
      await press("닫기");
      await press("선생님 연결");
      await pupil.getByText("연결됨", { exact: true }).waitFor();
      console.log("teacher directory and approval ok");
      await press("닫기");
      await press("공유하기");
      await pupil.locator("dialog .recipient").click();
      await press("선택한 게시판에 공유");
      await pupil.getByText("1명과 공유 중").waitFor();
      await page.bringToFront();
      await click("닫기");
      await click("테스트2");
      await page.locator(".post-title:enabled").click();
      assert.equal(await page.getByText("테스트 피드백").count(), 0);
      await click("재생");
      await page.getByRole("button", { name: "일시정지" }).waitFor();
      await click("음성으로 작성");
      await page.getByRole("button", { name: "종료" }).waitFor();
      await page.waitForTimeout(1500);
      await click("종료");
      await page.locator("dialog audio").waitFor();
      await page.locator("dialog textarea").fill("보컬 답글");
      await click("피드백 보내기");
      await page.locator(".reply").getByText("보컬 답글").waitFor();
      await pupil.bringToFront();
      await press("테스트0");
      await pupil.locator(".post-title:enabled").click();
      await pupil.locator(".reply").getByText("보컬 답글").waitFor();
      await pupil.locator(".reply .listen").click();
      await pupil.locator(".reply [aria-label=일시정지]").waitFor();
      console.log(
        "explicit sharing, private notes, teacher voice and playback ok",
      );
    }
  }
} finally {
  await browser.close();
}
