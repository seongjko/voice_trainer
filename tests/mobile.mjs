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
    seconds: 500,
    path: "test.wav",
    title: "보컬 연습 2026. 12. 19.",
  }));
  const calls = [];
  const pitchRows = new Map();
  let resumePitch;
  const lookupGate = new Promise((resolve) => {
    resumePitch = resolve;
  });
  let lookups = 0,
    testAnalysis = false;
  let fullDownloads = 0,
    saves = 0;
  await page.route("**/rest/v1/**", async (route) => {
    const table = new URL(route.request().url()).pathname.split("/").pop();
    if (table === "practice_month")
      return route.fulfill({ json: [{ day_number: 1, recordings: 4 }] });
    calls.push(table);
    if (table === "recording_pitch") {
      if (route.request().method() === "POST") {
        const { recording, cents } = route.request().postDataJSON();
        assert(
          cents.length && cents.length <= 1800 && cents.every(Number.isInteger),
        );
        pitchRows.set(recording, { cents });
        saves++;
        return route.fulfill({ status: 201 });
      }
      const ids = new URL(route.request().url()).searchParams
        .get("recording")
        .slice(4, -1)
        .split(",");
      assert(ids.length <= 20);
      if (testAnalysis && ids.includes("0")) {
        lookups++;
        if (pitchRows.size) await lookupGate;
      }
      return route.fulfill({
        json: ids.reverse().flatMap((recording) => {
          if (testAnalysis && recording === "0" && !pitchRows.has(recording))
            return [];
          return [
            {
              recording,
              cents: pitchRows.get(recording)?.cents ?? [
                6000, 6250, 6300, 6100,
              ],
            },
          ];
        }),
      });
    }
    if (table === "recording_stars") {
      const add = route.request().method() === "POST";
      const id = add
        ? route.request().postDataJSON().recording
        : new URL(route.request().url()).searchParams.get("recording").slice(3);
      posts.find((p) => p.id === id).starred = add;
      return route.fulfill({ status: 204 });
    }
    if (table === "share_recording") {
      const { item, target } = route.request().postDataJSON();
      posts.find((p) => p.id === item).boards = [target];
      return route.fulfill({ status: 204 });
    }
    return route.fulfill({
      json:
        table === "members"
          ? [member]
          : table === "board_page"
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
  await page
    .context()
    .route("**/functions/v1/vocal-audio**", (route) => route.abort());
  const launch = page.getByRole("status", { name: "연습실을 열고 있어요" });
  let startApp;
  const scriptGate = new Promise((resolve) => {
    startApp = resolve;
  });
  await page.route(
    "**/assets/index-*.js",
    async (route) => {
      await scriptGate;
      await route.continue();
    },
    { times: 1 },
  );
  await page.goto(process.env.APP_URL || "http://127.0.0.1:4175", {
    waitUntil: "commit",
  });
  await launch.waitFor();
  for (const width of [320, 1440]) {
    await page.setViewportSize({ width, height: 820 });
    const logo = await launch.locator("svg").boundingBox();
    assert(Math.abs(logo.x + logo.width / 2 - width / 2) < 1);
    assert(Math.abs(logo.y + logo.height / 2 - 410) < 30);
  }
  // Check the rendered wings independently, including SVG instances.
  const waveFrames = async (ms) => {
    await launch.evaluate((el, time) => {
      for (const animation of el.getAnimations({ subtree: true })) {
        animation.pause();
        animation.currentTime = time;
      }
    }, ms);
    const { x, y, width, height } = await launch.locator("svg").boundingBox();
    return Promise.all(
      [0, 0.7].map((offset) =>
        page.screenshot({
          clip: { x: x + width * offset, y, width: width * 0.3, height },
        }),
      ),
    );
  };
  const rest = await waveFrames(0);
  const pulse = await waveFrames(800);
  assert(!rest[0].equals(pulse[0]), "left waveform must move");
  assert(!rest[1].equals(pulse[1]), "right waveform must move");
  await page.emulateMedia({ reducedMotion: "reduce" });
  assert.equal(
    await launch.evaluate((el) => el.getAnimations({ subtree: true }).length),
    0,
  );
  await page.emulateMedia({ reducedMotion: "no-preference" });
  startApp();
  await launch.waitFor({ state: "hidden" });
  await page.locator("[name=email]").fill("fixture@example.com");
  await page.locator("[name=password]").fill("fixture");
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("로그인");
  await page.locator(".item").first().waitFor();
  await page.locator(".practice-days [aria-current=date]").waitFor();
  assert.equal(
    await page
      .locator(".practice-days span")
      .first()
      .getAttribute("data-level"),
    "4",
  );
  await click("연습 현황 안내");
  await page.getByText(/초록색이 진해져요/).waitFor();
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(".practice-hint").count(), 0);
  assert.deepEqual(
    calls.filter((x) => x !== "recording_pitch"),
    ["board_page"],
  );
  assert.equal(await page.locator(".mode-switch").count(), 0);
  for (const width of [1440, 768, 390, 360, 320]) {
    await page.setViewportSize({ width, height: 820 });
    const calendar = page.locator(".practice-days");
    assert.deepEqual(await calendar.locator("strong").allTextContents(), [
      ..."일월화수목금토",
    ]);
    assert(
      await calendar.evaluate((grid) => {
        const today = new Date(
          new Date().toLocaleString("en-US", { timeZone: "Asia/Seoul" }),
        );
        const columns = [...grid.querySelectorAll("strong")].map(
          (el) => el.offsetLeft,
        );
        const days = [...grid.querySelectorAll("span")];
        return (
          new Set(columns).size === 7 &&
          days.length ===
            new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate() &&
          days.every((el) => {
            const weekday = new Date(
              today.getFullYear(),
              today.getMonth(),
              Number(el.textContent),
            ).getDay();
            return el.offsetLeft === columns[weekday];
          })
        );
      }),
    );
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
  assert.equal(
    (await page.locator(".feed-heading h2").innerText()).trim(),
    "내 연습실",
  );
  await page.getByLabel("별표 추가").first().click();
  await page.getByLabel("별표 해제").waitFor();
  let openStudio;
  const sessionGate = new Promise((resolve) => {
    openStudio = resolve;
  });
  await page.route(
    "**/rest/v1/rpc/board_page**",
    async (route) => {
      await sessionGate;
      await route.fallback();
    },
    { times: 1 },
  );
  await page.reload();
  await launch.waitFor();
  openStudio();
  await page.locator(".item").nth(2).waitFor();
  assert(await launch.isHidden());
  const listCalls = () => calls.filter((x) => x === "board_page").length;
  await page.locator(".pitch-plot").nth(2).waitFor();
  const pitchCalls = () => calls.filter((x) => x === "recording_pitch").length;
  const beforeTabs = listCalls(),
    beforePitch = pitchCalls();
  let releaseStars;
  const gate = new Promise((resolve) => {
    releaseStars = resolve;
  });
  let requests = 0;
  const holdStars = async (route) => {
    requests++;
    await gate;
    await route.fallback();
  };
  await page.route("**/rest/v1/rpc/board_page**", holdStars);
  const started = page.waitForRequest("**/rest/v1/rpc/board_page**");
  await click("잘된 연습");
  await started;
  await click("연습 기록");
  await page.locator(".post-title:enabled").nth(2).waitFor();
  await click("잘된 연습");
  releaseStars();
  await page.locator(".post-title:enabled").first().waitFor();
  await page.unroute("**/rest/v1/rpc/board_page**", holdStars);
  assert.equal(requests, 1);
  await click("연습 기록");
  await page.locator(".post-title:enabled").nth(2).waitFor();
  await click("잘된 연습");
  await page.locator(".pitch-plot").first().waitFor();
  assert.equal(pitchCalls(), beforePitch);
  assert.equal(listCalls(), beforeTabs + 1);
  await page.getByLabel("별표 해제").waitFor();
  assert.equal(await page.locator(".item").count(), 1);
  await click("별표 해제");
  await page.getByText("아직 별표를 표시한 연습이 없어요").waitFor();
  await click("연습 기록");
  await page.locator(".item").first().waitFor();
  const afterUnstar = listCalls();
  await click("잘된 연습");
  await page.getByText("아직 별표를 표시한 연습이 없어요").waitFor();
  await click("연습 기록");
  await page.locator(".post-title:enabled").nth(2).waitFor();
  assert.equal(listCalls(), afterUnstar);
  assert.equal(await page.getByLabel("별표 해제").count(), 0);
  const wav = Buffer.alloc(8000044);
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
  wav.writeUInt32LE(wav.length - 44, 40);
  for (let i = 44; i < wav.length; i += 2)
    wav.writeInt16LE(9000 * Math.sin(i / 2000) * Math.sin(i / 10), i);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const [worker] = page.context().serviceWorkers();
  // Hold the tail indefinitely so a player waiting for the entire file fails.
  await worker.evaluate(() => {
    const original = self.fetch;
    self.fetch = async (...args) => {
      const response = await original(...args);
      if (!response.headers.get("content-range")?.startsWith("bytes 0-"))
        return response;
      const bytes = new Uint8Array(await response.arrayBuffer());
      return new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(bytes.slice(0, 600000));
          },
        }),
        { status: 206, headers: response.headers },
      );
    };
  });
  const ranges = [];
  const prefetched = [];
  let releaseAudio;
  const audioGate = new Promise((resolve) => {
    releaseAudio = resolve;
  });
  let holdAudio = false;
  await page.context().route("**/functions/v1/vocal-audio**", async (route) => {
    const headers = await route.request().allHeaders();
    assert.equal(new URL(route.request().url()).search, "");
    assert.equal(headers["x-region"], "eu-west-1");
    if (headers["x-recording-id"] !== posts[0].id) {
      if (!headers.range) prefetched.push(headers["x-recording-id"]);
      if (headers["x-recording-id"] === "extra16" && !headers.range)
        return route.fulfill({ body: wav, contentType: "audio/wav" });
      return route.abort();
    }
    if (!headers.range) {
      fullDownloads++;
      if (holdAudio) await audioGate;
      return route.fulfill({ body: wav, contentType: "audio/wav" });
    }
    assert.equal(headers.authorization, "Bearer local");
    const start = Number(/^bytes=(\d+)-/.exec(headers.range)[1]);
    ranges.push(start);
    return route.fulfill({
      status: 206,
      body: wav.subarray(start),
      contentType: "audio/wav",
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Expose-Headers": "Content-Range, Accept-Ranges",
        "Accept-Ranges": "bytes",
        "Content-Range": `bytes ${start}-${wav.length - 1}/${wav.length}`,
      },
    });
  });
  const first = page.locator(".item").first();
  const saved = page.waitForResponse(
    (r) =>
      r.url().includes("/recording_pitch") && r.request().method() === "POST",
  );
  testAnalysis = true;
  await page.reload();
  await first.locator(".pitch-plot").waitFor();
  await saved;
  assert.equal(fullDownloads, 1);
  // A local analysis and playback must use the same downloaded bytes.
  await first.getByRole("button", { name: "재생", exact: true }).click();
  await first.getByRole("button", { name: "일시정지", exact: true }).click();
  assert(
    (await first.locator("audio").evaluate((el) => el.src)).startsWith("blob:"),
  );
  assert.equal(fullDownloads, 1);
  assert.equal(ranges.length, 0);
  holdAudio = true;
  prefetched.length = 0;
  await page.reload();
  await first.getByText("음정 그래프 불러오는 중…").waitFor();
  assert.equal(await first.getByText("음정 분석 중…").count(), 0);
  await page.waitForTimeout(150);
  assert.equal(fullDownloads, 1);
  assert.deepEqual(prefetched, []);
  const offscreen = page.waitForRequest(
    (r) =>
      r.url().includes("vocal-audio") && r.headers()["x-recording-id"] === "2",
  );
  resumePitch();
  await page.locator(".pitch-plot").nth(2).waitFor();
  await offscreen;
  assert.equal(saves, 1);
  assert.equal(lookups, 2);
  assert.equal(fullDownloads, 2);
  assert.equal(ranges.length, 0);
  assert.equal(await first.locator("audio").evaluate((el) => el.paused), true);
  const labels = await first.locator(".pitch-line span").allTextContents();
  assert(labels.includes("도") && labels.includes("도♯"));
  assert.doesNotMatch(await first.innerText(), /최저|최고/);
  await first.locator(".pitch-plot").waitFor();
  assert.equal(await page.getByText("파형", { exact: true }).count(), 0);
  await first.getByText("개인 메모 표시").click();
  await first.getByText("나만 보기", { exact: true }).last().waitFor();
  await first.locator(".mark-surface").click();
  assert(
    Math.abs(
      Number(
        await first.locator(".mark-surface").getAttribute("aria-valuenow"),
      ) /
        1000 -
        250,
    ) < 4,
  );
  await first.getByText("취소").click();
  const line = first.locator(".pitch-playhead");
  await first.getByLabel("재생 위치").fill("250");
  assert.equal(await line.evaluate((el) => el.style.left), "50%");
  assert.equal(await first.locator(".pitch-line.active").count(), 0);
  await page.screenshot({ path: "/tmp/playhead320.png" });
  await first.getByLabel("재생 위치").fill("8");
  await first.getByText("00:08").waitFor();
  assert.equal(await first.locator("audio").evaluate((a) => a.paused), true);
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await page.screenshot({ path: "/tmp/pitch320.png" });
  await page.locator(".post-title").first().click();
  const detail = page.locator("#detail");
  await detail.getByLabel("개인 메모 작성").waitFor();
  await detail.screenshot({ path: "/tmp/detail320.png" });
  await page.setViewportSize({ width: 390, height: 820 });
  await page.getByRole("button", { name: "재생", exact: true }).first().click();
  await page.waitForFunction(
    () => document.querySelector(".deck audio").currentTime > 8,
  );
  assert.equal(ranges.filter((start) => start === 0).length, 1);
  holdAudio = false;
  releaseAudio();
  await page.waitForFunction(
    () =>
      parseFloat(document.querySelector(".pitch-playhead").style.left) > 1.6,
  );
  await page.getByLabel("재생 위치").first().fill("420");
  await page.waitForFunction(() => {
    const audio = document.querySelector(".deck audio");
    return !audio.seeking && audio.currentTime > 420;
  });
  assert(ranges.some((offset) => offset >= 600000));
  await click("일시정지");
  await page.waitForFunction(
    () =>
      parseFloat(document.querySelector(".pitch-playhead").style.left) >= 84,
  );
  await first.getByText("개인 메모 표시").click();
  const slider = first.getByLabel("앞뒤 재생 시간");
  assert.equal(await slider.inputValue(), "2");
  await slider.fill("1");
  const center =
    Number(await first.locator(".mark-surface").getAttribute("aria-valuenow")) /
    1000;
  await first.getByLabel("선택한 부분 듣기").click();
  await page.waitForFunction((t) => {
    const audio = document.querySelector(".deck audio");
    return (
      !audio.paused && audio.currentTime >= t - 1.01 && audio.currentTime < t
    );
  }, center);
  await page.waitForFunction((t) => {
    const audio = document.querySelector(".deck audio");
    return audio.paused && Math.abs(audio.currentTime - t - 1) < 0.05;
  }, center);
  await first.locator(".mark-detail").getByText("취소").click();
  await detail.screenshot({ path: "/tmp/detail390.png" });
  const dl = page.waitForEvent("download");
  await page.getByLabel("녹음 메뉴").first().click();
  await click("다운로드");
  assert((await dl).suggestedFilename().endsWith(".wav"));
  await page.getByLabel("개인 메모 작성").fill("내 메모");
  await click("음성으로 작성");
  await page.locator("dialog").getByText("종료").waitFor();
  await page.waitForTimeout(1200);
  await click("종료");
  await page.locator("dialog textarea").waitFor();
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
  await page.locator(".thread-toggle").first().getByText("2").waitFor();
  await page.locator(".post-title").first().click();
  const journals = detail.locator(".journal");
  assert.match(await journals.first().innerText(), /나의 메모/);
  assert.doesNotMatch(await journals.first().innerText(), /발성 피드백/);
  assert.match(await journals.last().innerText(), /발성 피드백/);
  for (let i = 0; i < 18; i++) posts.push({ ...posts[0], id: "extra" + i });
  const lastAudio = page.waitForResponse(
    (r) =>
      r.url().includes("vocal-audio") &&
      r.request().headers()["x-recording-id"] === "extra16",
  );
  const beforeFullPage = pitchCalls();
  prefetched.length = 0;
  await click("새로고침");
  await page.locator(".pitch-plot").nth(19).waitFor();
  assert.equal(pitchCalls(), beforeFullPage + 1);
  await (await lastAudio).finished();
  assert.equal(
    new Set(prefetched.filter((id) => id.startsWith("extra"))).size,
    17,
  );
  const last = page.locator(".item").nth(19);
  await last.scrollIntoViewIfNeeded();
  await last.getByRole("button", { name: "재생", exact: true }).click();
  await last.getByRole("button", { name: "일시정지", exact: true }).click();
  assert(
    (await last.locator("audio").evaluate((el) => el.src)).startsWith("blob:"),
  );
  assert.equal(prefetched.filter((id) => id === "extra16").length, 1);
  assert.equal(pitchCalls(), beforeFullPage + 1);
  await click("다음");
  await page.getByText("2 / 2").waitFor();
  await page.locator(".item").last().waitFor();
  assert.equal(await page.locator(".item").count(), 1);
  const beforeBack = listCalls();
  await click("이전");
  await page.locator(".post-title:enabled").nth(19).waitFor();
  await click("다음");
  await page.getByText("2 / 2").waitFor();
  assert.equal(listCalls(), beforeBack);
  // Expire the freshness window without firing the polling timer.
  await page.evaluate(() => {
    const now = Date.now;
    Date.now = () => now() + 31000;
  });
  let resume;
  const pending = new Promise((resolve) => {
    resume = resolve;
  });
  await page.route(
    "**/rest/v1/rpc/board_page**",
    async (route) => {
      await pending;
      await route.fallback();
    },
    { times: 1 },
  );
  await click("이전");
  const cached = page.locator(".post-title").nth(19);
  await cached.waitFor();
  assert(await cached.isDisabled());
  assert.equal(await page.locator(".pitch-plot").count(), 0);
  resume();
  await page.locator(".post-title:enabled").nth(19).waitFor();
  for (const id of ["A", "B"]) {
    data.members.push({ id, nickname: "선생님 " + id, teacher: true });
    data.pairs.push({
      id: "room" + id,
      tutor: id,
      pupil: member.id,
      accepted_at: "2020-01-01T00:00:00Z",
    });
  }
  await click("새로고침");
  await click("선생님 A");
  await page.getByText("첫 녹음을 올려 보세요").waitFor();
  const beforeRoomReturn = listCalls();
  await click("내 연습실");
  await page.locator(".post-title:enabled").nth(19).waitFor();
  await click("선생님 A");
  await page.getByText("첫 녹음을 올려 보세요").waitFor();
  await click("내 연습실");
  await page.locator(".post-title:enabled").nth(19).waitFor();
  assert.equal(listCalls(), beforeRoomReturn);
  await page
    .getByRole("button", { name: "공유하기", exact: true })
    .first()
    .click();
  await page
    .locator("dialog")
    .getByRole("button", { name: "선생님 A" })
    .click();
  await click("선택한 게시판에 공유");
  await page.getByText("1명과 공유 중").waitFor();
  assert.deepEqual(posts[0].boards, ["roomA"]);
  posts[0].boards.push("roomB");
  posts[0].readers = ["A"];
  await click("새로고침");
  await page.getByText("1/2 확인").waitFor();
  await page.locator(".post-title").first().click();
  await page.locator(".recording.opened .read").waitFor();
  await page.locator(".recording.opened .unread").waitFor();
  const picker = page.waitForEvent("filechooser");
  await click("파일 업로드");
  await (await picker).setFiles([]);
  await click("녹음");
  await page.getByText("일시정지").waitFor();
  await page.waitForTimeout(1400);
  await click("종료");
  await page.locator("dialog audio").waitFor();
  await click("취소");
  // Simulate a recorder that emits no bytes when asked for periodic chunks.
  await page.evaluate(() => {
    const start = MediaRecorder.prototype.start;
    MediaRecorder.prototype.start = function (slice) {
      if (slice) this.ondataavailable = () => {};
      return slice ? start.call(this, slice) : start.call(this);
    };
  });
  await click("녹음");
  await click("종료");
  await page.getByText(/파일에 담기지 않았어요/).waitFor();
  assert.equal(await page.getByText("다시 시도").count(), 0);
  await click("녹음 시작");
  await page.getByText("일시정지").waitFor();
  await page.waitForTimeout(1300);
  await click("종료");
  await page.locator("dialog audio").waitFor();
  assert(await page.getByRole("button", { name: "저장하기" }).isEnabled());
  const input = page.locator("dialog input[type=file]");
  await input.setInputFiles({
    name: "empty.wav",
    mimeType: "audio/wav",
    buffer: Buffer.alloc(0),
  });
  await page.getByText(/빈 파일이에요/).waitFor();
  await input.setInputFiles({
    name: "test.xyz",
    mimeType: "audio/wav",
    buffer: Buffer.from("test"),
  });
  await page.getByText(/지원하지 않는 형식/).waitFor();
  await input.setInputFiles({
    name: "test.wav",
    mimeType: "audio/wav",
    buffer: wav,
  });
  await page.locator("dialog audio").waitFor();
  console.log("mobile studio ok");
} finally {
  await browser.close();
}
