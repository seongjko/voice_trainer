// Use only with a designated debug account. Restores its initial role.
import { chromium } from "playwright";
import assert from "node:assert/strict";
assert(process.env.APP_URL && process.env.MODE_TEST_PIN);
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
try {
  const page = await browser.newPage({ viewport: { width: 320, height: 800 } });
  page.setDefaultTimeout(12000);
  await page.goto(process.env.APP_URL);
  await page.locator("[name=email]").fill("admin");
  await page.locator("[name=password]").fill(process.env.MODE_TEST_PIN);
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  const toggle = page.locator(".mode-switch");
  await toggle.waitFor();
  const first = await toggle.innerText();
  const student = first.includes("학생");
  for (const teacher of [student, !student]) {
    await toggle.click();
    await page
      .getByText(teacher ? "선생님 모드" : "학생 모드", { exact: true })
      .waitFor();
    await page
      .getByRole("button", { name: teacher ? /연결 요청/ : /선생님 연결/ })
      .waitFor();
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.reload();
    await page
      .getByText(teacher ? "선생님 모드" : "학생 모드", { exact: true })
      .waitFor();
  }
  await page.getByRole("button", { name: "설정", exact: true }).click();
  await page.getByRole("button", { name: "로그아웃" }).click();
  await page.getByRole("heading", { name: "로그인" }).waitFor();
  console.log("Mode switch, reload, and logout passed");
} finally {
  await browser.close();
}
