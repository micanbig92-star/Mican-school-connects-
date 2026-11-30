const CACHE_NAME = "mican-schools-connect-v1";

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      await self.clients.claim();

      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      );
    })()
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  event.respondWith(
    fetch(event.request).catch(
      () =>
        new Response("You are offline. Please reconnect to use Tutorial.", {
          status: 503,
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
          },
        })
    )
  );
});