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
