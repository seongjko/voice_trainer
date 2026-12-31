import { chromium, devices } from "playwright";
import assert from "node:assert/strict";
import { studioPage } from "./fixture.mjs";
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME || (process.env.CI ? undefined : "/usr/bin/chromium"),
});
try {
  for (const platform of [
    "android",
    "ios",
    "safari",
    "oldChrome",
    "oldSafari",
  ]) {
    const android = platform === "android" || platform === "oldChrome";
    const device = devices[android ? "Pixel 7" : "iPhone 13"];
    const userAgent = android
      ? device.userAgent.replace(
          /Chrome\/\d+/,
          platform === "oldChrome" ? "Chrome/149" : "Chrome/150",
        )
      : device.userAgent.replace(
          /Version\/[\d.]+/,
          "Version/" +
            (platform === "oldSafari"
              ? "16.3"
              : platform === "safari"
                ? "26.0"
                : "18.1"),
        );
    const page = await browser.newPage({
      ...device,
      userAgent,
      locale: "ko-KR",
    });
    page.setDefaultTimeout(5000);
    const teacher = { id: "teacher", nickname: "선생님", teacher: true };
    const pupil = { id: "student", nickname: "수강생", teacher: false };
    const member = platform === "android" ? teacher : pupil;
    const pair = {
      id: "board",
      tutor: teacher.id,
      pupil: pupil.id,
      accepted_at: new Date().toISOString(),
    };
    const post = {
      id: "practice",
      room: pair.id,
      author: pupil.id,
      title: "스케일 연습",
      created: new Date().toISOString(),
      path: "practice.wav",
      seconds: 10,
    };
    let failTest = false;
    await page.route("**/functions/v1/send-push?test=1", (route) => {
      assert(enabled);
      assert.equal(
        route.request().postDataJSON().endpoint,
        "https://web.push.apple.com/fixture",
      );
      return route.fulfill({ status: failTest ? 502 : 204 });
    });
    let failStatus = false;
    let enabled = false,
      schedule;
    await page.route("**/auth/v1/token**", (r) =>
      r.fulfill({
        json: {
          access_token: "local",
          refresh_token: "fixture",
          expires_in: 3600,
          user: { id: member.id, user_metadata: member },
        },
      }),
    );
    await page
      .context()
      .route("**/functions/v1/vocal-audio**", (r) => r.abort());
    await page.route("**/rest/v1/**", (r) => {
      const req = r.request(),
        key = new URL(req.url()).pathname.split("/").pop();
      if (key === "push_schedules") {
        if (req.method() === "POST") {
          schedule = req.postDataJSON();
          return r.fulfill({ status: 201 });
        }
        return r.fulfill({ json: schedule ? [schedule] : [] });
      }
      if (key === "board_page")
        return r.fulfill({
          json: studioPage(
            { members: [pupil, teacher], pairs: [pair], posts: [post] },
            member,
            req.postDataJSON(),
          ),
        });
      if (key === "recording_pitch")
        return r.fulfill({
          json: [{ recording: "practice", cents: [6000, 6200, 6400] }],
        });
      if (key === "push_device") {
        const { operation, address } = req.postDataJSON();
        assert.equal(address, "https://web.push.apple.com/fixture");
        if (operation === "status" && failStatus)
          return r.fulfill({ status: 400, json: { message: "fixture" } });
        if (operation !== "status") enabled = operation === "enable";
        return r.fulfill({ json: enabled });
      }
      if (key === "new_recovery_code")
        return r.fulfill({ json: "a".repeat(32) });
      if (key === "push_position") return r.fulfill({ json: 0 });
      return r.fulfill({ json: [] });
    });
    await page.addInitScript((installed) => {
      Object.defineProperty(navigator, "standalone", { value: installed });
      const subscription = {
        endpoint: "https://web.push.apple.com/fixture",
        toJSON() {
          return { keys: { auth: "key", p256dh: "public" } };
        },
        async unsubscribe() {
          sessionStorage.removeItem("pushActive");
          return true;
        },
      };
      Object.defineProperty(window, "Notification", {
        value: {
          permission: sessionStorage.pushActive ? "granted" : "default",
          async requestPermission() {
            this.permission = "granted";
            return this.permission;
          },
        },
      });
      Object.defineProperty(
        ServiceWorkerRegistration.prototype,
        "pushManager",
        {
          get: () => ({
            async getSubscription() {
              return sessionStorage.pushActive ? subscription : null;
            },
            async subscribe(options) {
              if (!options.userVisibleOnly || !options.applicationServerKey)
                throw Error();
              sessionStorage.pushActive = "yes";
              return subscription;
            },
          }),
        },
      );
    }, platform === "ios");
    await page.goto(process.env.APP_URL);
    await page.locator("[name=email]").fill("local@example.com");
    await page.locator("[name=password]").fill("fixture");
    const click = (name) =>
      page.getByRole("button", { name, exact: true }).click();
    await click("로그인");
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.locator("header").waitFor();
    if (process.env.CAPTURE_GUIDE && platform === "android")
      await page
        .locator("header")
        .screenshot({ path: "public/guide/settings.png" });
    assert.equal(
      await page.getByRole("button", { name: "로그아웃" }).count(),
      0,
    );
    await click("설정");
    const dialog = page.getByRole("dialog");
    await dialog
      .getByRole("button", {
        name: android ? "안드로이드" : "iOS",
        pressed: true,
      })
      .waitFor();
    const guide = await dialog.locator(".push-guide").innerText();
    if (platform === "oldChrome") {
      assert.match(guide, /Chrome 149/);
      assert.match(guide, /홈 화면에 추가/);
      assert.doesNotMatch(guide, /설치 및 바로가기 만들기/);
      await page.close();
      continue;
    }
    if (platform === "oldSafari") {
      await dialog.getByText(/웹 푸시를 받으려면 iOS/).waitFor();
      assert.equal(
        await dialog.getByRole("button", { name: "알림 받기" }).count(),
        0,
      );
      await page.close();
      continue;
    }
    if (platform === "android") {
      assert.match(guide, /Chrome 150/);
      assert.match(guide, /설치 및 바로가기 만들기/);
    }
    if (platform === "ios") assert.doesNotMatch(guide, /웹 앱으로 열기/);
    if (platform === "safari") {
      assert.match(guide, /웹 앱으로 열기/);
      await dialog.getByText(/홈 화면에 추가한 뒤/).waitFor();
      assert.equal(
        await dialog.getByRole("button", { name: "알림 받기" }).count(),
        0,
      );
      await page.close();
      continue;
    }
    await dialog.getByRole("button", { name: "설정 닫기" }).waitFor();
    await dialog.evaluate(async (el) =>
      Promise.all(
        [...el.querySelectorAll("img")].map((img) =>
          img.decode().catch(() => {}),
        ),
      ),
    );
    if (process.env.CAPTURE_GUIDE)
      await page
        .locator(".push-card")
        .screenshot({ path: "public/guide/" + platform + ".png" });
    else
      assert(
        await dialog
          .locator("img")
          .evaluateAll(
            (imgs) =>
              imgs.length === 2 && imgs.every((i) => i.naturalWidth > 0),
          ),
      );
    assert.equal(await page.locator("header .lucide-key-round").count(), 0);
    await click("비밀번호 복구 코드");
    page.once("dialog", (d) => d.accept());
    await click("새 복구 코드 발급");
    await dialog.locator("code").waitFor();
    await click("닫기 (다시 표시되지 않음)");
    await click("비밀번호 복구 코드");
    assert.equal(await dialog.locator("code").count(), 0);
    await click("닫기");
    if (await dialog.getByText(/서버 알림 설정/).count()) {
      await page.close();
      continue;
    }
    await click(platform === "ios" ? "안드로이드" : "iOS");
    await dialog
      .getByText(platform === "ios" ? /설치 없이도/ : /iOS 16.4/)
      .waitFor();
    await dialog.getByText(/월~금 09:00/).click();
    assert.equal(
      await dialog.locator(".push-days [aria-pressed=true]").count(),
      5,
    );
    await click("토요일");
    await dialog.getByLabel("시작 시간").fill("10:30");
    await dialog.getByLabel("종료 시간").fill("10:00");
    assert(
      await dialog.getByRole("button", { name: "시간 저장" }).isDisabled(),
    );
    await dialog.getByLabel("종료 시간").fill("17:00");
    assert.equal(await dialog.locator("input[type=date]").count(), 0);
    assert.doesNotMatch(await dialog.innerText(), /시작일|종료일/);
    await click("시간 저장");
    await dialog.getByText("모든 기기에 저장했어요.").waitFor();
    assert.deepEqual(schedule, {
      weekdays: [1, 2, 3, 4, 5, 6],
      starts: 630,
      ends: 1020,
    });
    await dialog
      .locator(".push-hours")
      .screenshot({ path: "/tmp/schedule-" + platform + ".png" });
    assert.equal(await dialog.getByText("테스트 알림 보내기").count(), 0);
    await click("알림 받기");
    await dialog.getByText("알림 끄기").waitFor();
    assert(enabled);
    await click("테스트 알림 보내기");
    await dialog.getByText(/테스트 알림을 보냈어요/).waitFor();
    failTest = true;
    await click("테스트 알림 보내기");
    await dialog.getByText(/테스트 알림을 보내지 못했어요/).waitFor();
    await click("설정 닫기");
    await click("설정");
    await dialog.getByText(/알림 켜짐/).waitFor();
    await click("설정 닫기");
    await page.reload();
    await page.locator("header").waitFor();
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await click("설정");
    await dialog.getByText(/알림 켜짐/).waitFor();
    await click("설정 닫기");
    failStatus = true;
    await click("설정");
    await dialog.getByText(/알림 상태 확인 필요/).waitFor();
    assert.doesNotMatch(await dialog.innerText(), /알림 꺼짐/);
    failStatus = false;
    await click("다시 확인");
    await dialog.getByText(/알림 켜짐/).waitFor();
    await dialog.getByText(/10:30 – 17:00/).click();
    assert.equal(await dialog.getByLabel("종료 시간").inputValue(), "17:00");
    await click("기본값 복원");
    assert.equal(await dialog.getByLabel("시작 시간").inputValue(), "09:00");
    await click("알림 끄기");
    await dialog.getByRole("button", { name: "알림 받기" }).waitFor();
    assert(!enabled);
    await click("설정 닫기");
    await page.evaluate(
      () => (location.hash = "recording=practice&board=board"),
    );
    await page.locator(".recording.opened").waitFor();
    await page.route("**/auth/v1/logout**", (r) => r.fulfill({ status: 204 }));
    await click("설정");
    await click("로그아웃");
    await page.getByRole("heading", { name: "로그인" }).waitFor();
    await page.close();
  }
  console.log("notification settings and links ok");
} finally {
  await browser.close();
}

const handlers = {};
let notification, opened;
globalThis.self = {
  location: { origin: "https://fixture.invalid" },
  addEventListener: (name, fn) => {
    handlers[name] = fn;
  },
  registration: {
    showNotification: async (_, options) => {
      notification = options;
    },
  },
  clients: {
    openWindow: async (url) => {
      opened = url;
    },
  },
};
await import("../public/sw.js");
for (const kind of ["recording", "question", "feedback"]) {
  const payload = {
    kind,
    board: "board",
    recording: "practice",
    memo: "private",
  };
  handlers.push({ data: { json: () => payload }, waitUntil() {} });
  assert(!JSON.stringify(notification).includes("private"));
  handlers.notificationclick({
    notification: { ...notification, close() {} },
    waitUntil() {},
  });
  assert.equal(
    opened,
    "https://fixture.invalid/#recording=practice&board=board",
  );
}

handlers.push({ data: { json: () => ({ kind: "test" }) }, waitUntil() {} });
assert.match(notification.body, /테스트 알림/);
handlers.notificationclick({
  notification: { ...notification, close() {} },
  waitUntil() {},
});
assert.equal(opened, "https://fixture.invalid/");
