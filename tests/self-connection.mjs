import { studioPage } from "./fixture.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME || (process.env.CI ? undefined : "/usr/bin/chromium"),
});
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(6000);
  const me = { id: "fixture", nickname: "어드민 학생", teacher: false };
  const tutor = { id: "teacher", nickname: "어드민 선생님", teacher: true };
  let active = me;
  let lists = 0;
  const pair = {
    tutor: tutor.id,
    pupil: me.id,
    id: "self",
    accepted_at: new Date().toISOString(),
  };
  const data = { members: [me, tutor], requests: [], posts: [], pairs: [] };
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
  await page.context().route("**/functions/v1/vocal-audio**", (r) => r.abort());
  await page.route("**/rest/v1/**", (r) => {
    const req = r.request(),
      key = new URL(req.url()).pathname.split("/").pop();
    if (key === "operator_profile") {
      const { as_teacher } = req.postDataJSON();
      if (typeof as_teacher === "boolean") active = as_teacher ? tutor : me;
      return r.fulfill({
        json: { ...active, canSwitch: true, instructor: tutor.id },
      });
    }
    if (key === "requests" && req.method() === "POST") {
      assert.deepEqual(req.postDataJSON(), { tutor: tutor.id, pupil: me.id });
      data.requests = [pair];
      return r.fulfill({ status: 204 });
    }
    if (key === "accept_student") {
      assert.equal(req.postDataJSON().student, me.id);
      data.requests = [];
      data.pairs = [pair];
      return r.fulfill({ status: 204 });
    }
    if (key === "practice_month") return r.fulfill({ json: [] });
    if (key === "board_page") {
      lists++;
      return r.fulfill({ json: studioPage(data, active, req.postDataJSON()) });
    }
    if (key === "mark_read") {
      for (const id of req.postDataJSON().items) {
        const post = data.posts.find((p) => p.id === id);
        assert.notEqual(post.author, active.id);
        post.readers = [active.id];
      }
      return r.fulfill({ status: 204 });
    }
    if (key === "recording_pitch")
      return r.fulfill({
        json: [
          {
            recording: "practice",
            cents: [6000, 6200, 6300, 6600, 6500, 6200, 6000],
          },
        ],
      });
    if (key === "mark_pitch") {
      const {
        channel,
        recording,
        memo,
        start_at,
        end_at,
        verdict,
        labels,
        target,
      } = req.postDataJSON();
      assert.equal(channel, pair.id);
      const id = active.teacher ? "review" : "ask";
      data.posts.unshift({
        id,
        author: active.id,
        room: channel,
        parent: recording,
        kind: active.teacher ? "feedback" : "question",
        body: memo,
        start_ms: start_at,
        end_ms: end_at,
        rating: verdict || null,
        tags: labels,
        responds_to: target,
        created: new Date().toISOString(),
      });
      return r.fulfill({ json: id });
    }
    if (key === "compose") {
      const { memo, reply, channel } = req.postDataJSON();
      const post = {
        kind: active.teacher ? "feedback" : "question",
        id: active.teacher ? "feedback" : "question",
        author: active.id,
        parent: reply,
        room: channel,
        body: memo,
        created: new Date().toISOString(),
      };
      data.posts.unshift(post);
      return r.fulfill({ json: post });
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
  await click("닫기");
  await click("어드민 학생");
  await page.getByText(/월 공유 연습 현황/).waitFor();
  assert.equal(await page.locator(".request-count").count(), 0);
  assert.equal(await page.locator(".request-icon").innerText(), "");
  data.posts.push({
    id: "practice",
    author: me.id,
    room: pair.id,
    created: new Date().toISOString(),
    expires: new Date(Date.now() + 86400000).toISOString(),
    title: "발성 연습",
    automatic_title: false,
    path: "test.webm",
    body: "오늘은 호흡을 길게 연습했어요.",
    seconds: 30,
  });
  await click("학생 모드로 전환");
  await click("어드민 선생님");
  await page.locator(".post-title").click();
  const detail = page.locator(".recording.opened");
  await detail.locator(".post-meta .unread").waitFor();
  assert(!/어드민 학생|피드백 남기기/.test(await detail.innerText()));
  await detail.screenshot({ path: "/tmp/question.png" });
  await page.getByLabel("질문 작성").fill("어디서 숨을 쉴까요?");
  await click("질문 보내기");
  await page.getByLabel("질문 메뉴").waitFor();
  assert.equal(await page.locator(".item .feedback").count(), 0);
  await click("선생님 모드로 전환");
  await page.locator(".classroom .item").waitFor();
  await page.getByRole("button", { name: /피드백 대기/ }).click();
  await page.locator(".classroom .post-title:enabled").waitFor();
  const beforeBack = lists;
  await click("전체 게시글");
  await page.locator(".classroom .post-title:enabled").waitFor();
  assert.equal(lists, beforeBack);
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
  await page.locator(".post-title").click();
  await click("녹음 메뉴");
  assert.equal(await page.getByLabel("녹음 삭제").count(), 0);
  await click("녹음 메뉴");
  await detail.getByText("어디서 숨을 쉴까요?").waitFor();
  assert.equal(await detail.getByLabel("질문 작성").count(), 0);
  await detail.screenshot({ path: "/tmp/teacher-answer.png" });
  await page.getByLabel("피드백 작성").fill("호흡 점검");
  await click("피드백 보내기");
  await page.getByLabel("피드백 메뉴").waitFor();
  assert.equal(
    data.posts.find((p) => p.id === "practice").readers.includes(tutor.id),
    true,
  );
  await click("학생 모드로 전환");
  await click("어드민 선생님");
  await page.locator(".item .new").waitFor();
  await page.locator(".post-title").click();
  await page.getByText("호흡 점검").waitFor();
  await click("녹음 메뉴");
  await page.getByLabel("녹음 삭제").waitFor();
  await click("녹음 메뉴");
  assert.equal(await page.getByLabel("피드백 메뉴").count(), 0);
  await page.locator(".item .new").waitFor({ state: "detached" });
  assert.equal(
    data.posts.find((p) => p.id === "feedback").readers.includes(me.id),
    true,
  );
  await detail.locator(".post-meta .read").waitFor();
  await detail.locator(".question .read").waitFor();
  assert.equal(await detail.getByLabel("피드백 작성").count(), 0);
  await detail.screenshot({ path: "/tmp/student-answer.png" });
  await click("질문 표시");
  const surface = page.locator(".mark-surface");
  await surface.scrollIntoViewIfNeeded();
  const rect = await surface.boundingBox();
  await page.mouse.move(rect.x + rect.width * 0.6, rect.y + 30);
  await page.mouse.down();
  const pin = page.locator(".draft-pin");
  const before = await pin.boundingBox();
  await page.mouse.move(rect.x + rect.width * 0.3, rect.y + 30, { steps: 8 });
  const moved = await pin.boundingBox();
  assert(moved.x < before.x && moved.y > before.y);
  await page.mouse.up();
  await page.mouse.move(rect.x + 10, rect.y + 15);
  assert.deepEqual(await pin.boundingBox(), moved);
  assert.equal(
    await page.locator(".mark-band, .mark-detail input[type=number]").count(),
    0,
  );
  await page.getByLabel("음정 질문").fill("여기서 조이나요?");
  await click("질문 저장");
  await page.locator(".mark-pin").waitFor();
  await click("선생님 모드로 전환");
  await page.locator(".mark-pin").click();
  await click("이 질문에 답하기");
  await click("잘했어요");
  assert.doesNotMatch(
    await page.locator("form.mark-detail").innerText(),
    /태그|1:1 게시판|시작\(초\)|끝\(초\)/,
  );
  await page.getByLabel("음정 피드백").fill("이 느낌을 기억해요");
  await page
    .locator("form.mark-detail")
    .screenshot({ path: "/tmp/mark-editor.png" });
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await click("피드백 저장");
  await page.locator(".mark-body.good").waitFor();
  assert.equal(data.posts[0].responds_to, "ask");
  assert.equal(data.posts[0].start_ms, data.posts[0].end_ms);
  assert(Math.abs(data.posts[0].start_ms - 9000) < 200);
  await click("학생 모드로 전환");
  await click("어드민 선생님");
  await page.locator(".mark-pin").click();
  assert.match(
    await page.locator(".mark-body.good").innerText(),
    /이 느낌을 기억해요/,
  );
  await page.getByLabel("앞뒤 재생 시간").fill("5");
  await page.getByText("앞뒤 5초씩").waitFor();
  await page.locator(".recording").screenshot({ path: "/tmp/mark-result.png" });
  console.log("Admin self-connection UI passed");
} finally {
  await browser.close();
}
