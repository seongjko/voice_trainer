self.addEventListener("fetch", (event) => {
  if (event.request.mode === "navigate")
    event.respondWith(
      fetch(event.request).catch(
        () =>
          new Response("인터넷 연결을 확인하고 다시 시도해 주세요.", {
            headers: { "Content-Type": "text/plain;charset=utf-8" },
          }),
      ),
    );
});

self.addEventListener("install", (event) =>
  event.waitUntil(self.skipWaiting()),
);

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (
    request.destination !== "audio" ||
    url.origin !== self.location.origin ||
    !url.pathname.startsWith("/_recording/")
  )
    return;
  event.respondWith(streamAudio(event, url.pathname));
});

async function streamAudio(event, path) {
  const client = await self.clients.get(event.clientId);
  if (!client) return Response.error();
  // Ask the initiating tab on every seek, including after worker restarts.
  const { port1, port2 } = new MessageChannel();
  const credentials = await new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), 10000);
    port1.onmessage = ({ data }) => {
      clearTimeout(timer);
      resolve(data);
    };
    client.postMessage({ path }, [port2]);
  });
  port1.close();
  if (!credentials) return Response.error();
  const { url, headers, needsWave } = credentials;
  const range = event.request.headers.get("range");
  if (range) headers.range = range;
  const response = await fetch(url, {
    headers,
    cache: "no-store",
    signal: event.request.signal,
  });
  const media = new Headers({ "Cache-Control": "private, no-store" });
  for (const name of [
    "Content-Type",
    "Content-Length",
    "Accept-Ranges",
    "Content-Range",
  ]) {
    const value = response.headers.get(name);
    if (value) media.set(name, value);
  }
  const bounds = /^bytes 0-(\d+)\/(\d+)$/.exec(media.get("Content-Range"));
  if (
    needsWave &&
    (response.status === 200 ||
      (bounds && Number(bounds[1]) + 1 === Number(bounds[2])))
  ) {
    event.waitUntil(
      response
        .clone()
        .blob()
        .then((blob) => client.postMessage({ path, blob }))
        .catch(() => {}),
    );
  }
  return new Response(response.body, {
    status: response.status,
    headers: media,
  });
}

self.addEventListener("push", (event) => {
  const data = event.data?.json();
  const messages = {
    test: "테스트 알림이 도착했어요.",
    recording: "새 연습이 올라왔어요.",
    question: "연습에 새 질문이 도착했어요.",
    feedback: "선생님의 피드백이 도착했어요.",
  };
  if (!data || !Object.hasOwn(messages, data.kind)) return;
  event.waitUntil(
    self.registration.showNotification("Vocalog", {
      body: messages[data.kind],
      icon: "/192.png",
      tag: data.kind === "test" ? "test" : data.recording + "-" + data.kind,
      data: { board: data.board, recording: data.recording },
    }),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const { board, recording } = event.notification.data;
  const url = new URL("/", self.location.origin);
  if (board && recording)
    url.hash =
      "recording=" +
      encodeURIComponent(recording) +
      "&board=" +
      encodeURIComponent(board);
  event.waitUntil(self.clients.openWindow(url.href));
});
