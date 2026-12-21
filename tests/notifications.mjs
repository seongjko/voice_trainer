import { chromium, devices } from "playwright";
import assert from "node:assert/strict";
import { studioPage } from "./fixture.mjs";
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME || (process.env.CI ? undefined : "/usr/bin/chromium"),
});
try {
  for (const platform of ["android", "ios", "safari"]) {
    const page = await browser.newPage({
      ...devices[platform === "android" ? "Pixel 7" : "iPhone 13"],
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
    let enabled = false;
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
    await page.route("**/rest/v1/**", (r) => {
      const req = r.request(),
        key = new URL(req.url()).pathname.split("/").pop();
      if (key === "board_page")
        return r.fulfill({
          json: studioPage(
            { members: [pupil, teacher], pairs: [pair], posts: [post] },
            member,
            req.postDataJSON(),
          ),
        });
      if (key === "recording_pitch")
        return r.fulfill({ json: [{ cents: [6000, 6200, 6400] }] });
      if (key === "push_device") {
        const { operation, address } = req.postDataJSON();
        assert.equal(address, "https://web.push.apple.com/fixture");
        if (operation !== "status") enabled = operation === "enable";
        return r.fulfill({ json: enabled });
      }
      if (key === "push_position") return r.fulfill({ json: 0 });
      return r.fulfill({ json: [] });
    });
    await page.addInitScript((installed) => {
      Object.defineProperty(navigator, "standalone", { value: installed });
      let subscription = null;
      Object.defineProperty(window, "Notification", {
        value: {
          permission: "default",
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
              return subscription;
            },
            async subscribe(options) {
              if (!options.userVisibleOnly || !options.applicationServerKey)
                throw Error();
              return (subscription = {
                endpoint: "https://web.push.apple.com/fixture",
                toJSON() {
                  return { keys: { auth: "key", p256dh: "public" } };
                },
                async unsubscribe() {
                  subscription = null;
                  return true;
                },
              });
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
    await click("설정");
    const dialog = page.getByRole("dialog");
    await dialog
      .getByRole("button", {
        name: platform === "android" ? "안드로이드" : "iOS",
        pressed: true,
      })
      .waitFor();
    if (platform === "safari") {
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
    if (await dialog.getByText(/서버 알림 설정/).count()) {
      await page.close();
      continue;
    }
    await click(platform === "ios" ? "안드로이드" : "iOS");
    await dialog
      .getByText(platform === "ios" ? /설치 없이도/ : /iOS 16.4/)
      .waitFor();
    await click("알림 받기");
    await dialog.getByText("알림 끄기").waitFor();
    assert(enabled);
    await click("설정 닫기");
    await click("설정");
    await click("알림 끄기");
    await dialog.getByRole("button", { name: "알림 받기" }).waitFor();
    assert(!enabled);
    await click("설정 닫기");
    await page.evaluate(
      () => (location.hash = "recording=practice&board=board"),
    );
    await page.locator(".recording.opened").waitFor();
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
