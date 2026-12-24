/* Build replaces the version and asset list below. */
const BUILD = "__PASTPOINT_BUILD__";
const ASSETS = __PASTPOINT_ASSETS__;
const PRECACHE = __PASTPOINT_PRECACHE__;
const SCOPE = self.registration.scope;
const PREFIX = "pastpoint:" + encodeURIComponent(SCOPE) + ":";
const CACHE = PREFIX + BUILD;
const urlFor = path => new URL(path, SCOPE).href;
const assetUrls = new Set(ASSETS.map(urlFor));
const precacheUrls = new Set(PRECACHE.map(urlFor));

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll([...precacheUrls].map(url => new Request(url, { cache: "reload" })));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const owned = (await caches.keys()).filter(key => key.startsWith(PREFIX) && key !== CACHE);
    // Keep one previous release available to already-open pages.
    await Promise.all(owned.slice(0, -1).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("message", event => {
  if (event.data?.type === "keepalive") return;
});

self.addEventListener("push", event => {
  let title = "过点星";
  let body = "收到一条通知。";
  try {
    const data = event.data?.json();
    if (data && typeof data === "object") {
      title = data.title || title;
      body = data.body || body;
    }
  } catch { body = event.data?.text() || body; }
  event.waitUntil(self.registration.showNotification(title, {
    body, icon: urlFor("icons/pwa.png"), badge: urlFor("icons/pwa.png"),
  }));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  event.waitUntil((async () => {
    const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const own = clients.find(client => client.url.startsWith(SCOPE));
    if (own) return own.focus();
    return self.clients.openWindow(SCOPE);
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || !request.url.startsWith(SCOPE) || url.origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const response = await fetch(request, { cache: "no-cache" });
        if (response.ok) return response;
      } catch { /* Offline: use this release's shell. */ }
      const cache = await caches.open(CACHE);
      return (await cache.match(urlFor("index.html"))) || Response.error();
    })());
    return;
  }
  if (assetUrls.has(request.url) || url.pathname.startsWith(new URL("assets/", SCOPE).pathname)) {
    event.respondWith((async () => {
      const current = await caches.open(CACHE);
      const hit = await current.match(request);
      if (hit) return hit;
      // An open tab may still reference a previous release's hashed chunks.
      if (url.pathname.startsWith(new URL("assets/", SCOPE).pathname)) {
        for (const key of (await caches.keys()).filter(key => key.startsWith(PREFIX) && key !== CACHE)) {
          const previous = await (await caches.open(key)).match(request);
          if (previous) return previous;
        }
      }
      const response = await fetch(request);
      if (response.ok) event.waitUntil(current.put(request, response.clone()).catch(() => {}));
      return response;
    })());
  }
});
