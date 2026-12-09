const CACHE_NAME = "inventory-app-shell-v2";
const APP_ROOT = "/";

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const response = await fetch(APP_ROOT, { cache: "reload" });
      if (response.ok) {
        const html = await response.clone().text();
        await cache.put(APP_ROOT, response);
        const assetPaths = Array.from(
          html.matchAll(/(?:src|href)=["']([^"']*\/static\/[^"']+)["']/g),
          (match) => match[1],
        );
        await Promise.allSettled(
          assetPaths.map(async (assetPath) => {
            const assetUrl = new URL(assetPath, self.location.origin);
            const assetResponse = await fetch(assetUrl);
            if (assetResponse.ok) await cache.put(assetUrl, assetResponse);
          }),
        );
      }
      if (!self.registration.active) {
        await self.skipWaiting();
      } else {
        const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
        clients.forEach((client) => client.postMessage({ type: "OFFLINE_APP_UPDATE_AVAILABLE" }));
      }
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "ACTIVATE_OFFLINE_APP_UPDATE") {
    self.skipWaiting();
  }
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const cacheNames = await caches.keys();
      await Promise.all(
        cacheNames
          .filter((name) => name.startsWith("inventory-app-shell-") && name !== CACHE_NAME)
          .map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) caches.open(CACHE_NAME).then((cache) => cache.put(APP_ROOT, response.clone()));
          return response;
        })
        .catch(async () => (await caches.match(APP_ROOT)) || Response.error()),
    );
    return;
  }

  if (url.pathname.startsWith("/static/")) {
    event.respondWith(
      caches.match(request).then(async (cached) => {
        if (cached) return cached;
        const response = await fetch(request);
        if (response.ok) caches.open(CACHE_NAME).then((cache) => cache.put(request, response.clone()));
        return response;
      }),
    );
  }
});
