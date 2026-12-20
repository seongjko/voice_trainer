import { studioPage } from "./fixture.mjs";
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
  const page = await browser.newPage({ timezoneId: "Asia/Seoul" });
  page.setDefaultTimeout(6000);
  const member = { id: "me", nickname: "연습생", teacher: false };
  const data = { members: [member], pairs: [] };
  const posts = [14, 8, 1].map((day, i) => ({
    id: String(i),
    author: "me",
    room: "me",
    created: new Date(2026, 11, 19 - i, 11, 9).toISOString(),
    expires: new Date(Date.now() + day * 86400000).toISOString(),
    seconds: 5,
    path: "test.wav",
    title: "보컬 연습 2026. 12. 19.",
  }));
  const calls = [];
  await page.route("**/rest/v1/**", (route) => {
    const table = new URL(route.request().url()).pathname.split("/").pop();
    calls.push(table);
    return route.fulfill({
      json:
        table === "members"
          ? [member]
          : table === "studio_page"
            ? studioPage(
                { ...data, posts },
                member,
                route.request().postDataJSON(),
              )
            : [],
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
  assert.deepEqual(calls, ["studio_page"]);
  assert.equal(await page.locator(".mode-switch").count(), 0);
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
    assert.equal(
      await page.locator(".identity strong").innerText(),
      member.nickname,
    );
    assert.equal(await page.locator(".identity small").innerText(), "수강생");
    await page
      .locator("header")
      .screenshot({ path: "/tmp/header" + width + ".png" });
    await page.screenshot({ path: "/tmp/studio" + width + ".png" });
  }
  const wav = Buffer.alloc(80044);
  wav.write("RIFF");
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write("WAVEfmt ", 8);
  for (const [offset, value] of [
    [16, 16],
    [20, 1],
    [22, 1],
    [24, 8000],
    [28, 16000],
    [32, 2],
    [34, 16],
  ])
    wav.writeUInt16LE(value, offset);
  wav.write("data", 36);
  wav.writeUInt32LE(80000, 40);
  for (let i = 44; i < wav.length; i += 2)
    wav.writeInt16LE(9000 * Math.sin(i / 2000) * Math.sin(i / 10), i);
  await page.route("**/functions/v1/vocal-audio**", (r) =>
    r.fulfill({ body: wav, contentType: "audio/wav" }),
  );
  await page.locator(".item").first().click();
  const detail = page.locator("#detail");
  await detail.getByText("선생님 피드백").waitFor();
  await detail.screenshot({ path: "/tmp/detail320.png" });
  await page.setViewportSize({ width: 390, height: 820 });
  await click("재생");
  await click("일시정지");
  await page.locator(".peaks").waitFor();
  await detail.screenshot({ path: "/tmp/detail390.png" });
  const dl = page.waitForEvent("download");
  await click("다운로드");
  assert((await dl).suggestedFilename().endsWith(".wav"));
  await click("개인 메모 작성");
  await page.locator("textarea").waitFor();
  await click("취소");
  await page.reload();
  await page.locator(".item").first().waitFor();
  assert.equal(await page.locator(".mode-switch").count(), 0);
  posts.push(
    {
      ...posts[0],
      id: "note",
      kind: "private_note",
      parent: "0",
      path: null,
      body: "나의 메모",
    },
    {
      ...posts[0],
      id: "comment",
      kind: "feedback",
      readers: [member.id],
      parent: "0",
      room: "pair",
      path: null,
      body: "발성 피드백",
      author: "teacher",
      seen: true,
    },
  );
  await click("새로고침");
  await page.locator(".feedback").waitFor();
  await page.locator(".item").first().click();
  const journals = detail.locator(".journal");
  assert.match(await journals.first().innerText(), /나의 메모/);
  assert.doesNotMatch(await journals.first().innerText(), /발성 피드백/);
  assert.match(await journals.last().innerText(), /발성 피드백/);
  for (let i = 0; i < 18; i++) posts.push({ ...posts[0], id: "extra" + i });
  await click("새로고침");
  await click("다음");
  await page.getByText("2 / 2").waitFor();
  await page.locator(".item").last().waitFor();
  assert.equal(await page.locator(".item").count(), 1);
  let resume;
  const pending = new Promise((resolve) => {
    resume = resolve;
  });
  await page.route(
    "**/rest/v1/rpc/studio_page**",
    async (route) => {
      await pending;
      await route.fallback();
    },
    { times: 1 },
  );
  await click("이전");
  const cached = page.locator(".item").nth(19);
  await cached.waitFor();
  assert(await cached.isDisabled());
  resume();
  await page.locator(".item:enabled").nth(19).waitFor();
  for (const id of ["A", "B"]) {
    data.members.push({ id, nickname: "선생님 " + id, teacher: true });
    data.pairs.push({
      id: "room" + id,
      tutor: id,
      pupil: member.id,
      accepted_at: "2020-01-01T00:00:00Z",
    });
  }
  posts[0].readers = ["A"];
  await click("새로고침");
  await page.getByText("1/2 확인").waitFor();
  await page.locator(".item").first().click();
  await detail.locator(".recording .read").waitFor();
  await detail.locator(".recording .unread").waitFor();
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
