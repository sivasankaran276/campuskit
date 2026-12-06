const PAGES_CACHE = "campuskit-pages-v1";
const STATIC_CACHE = "campuskit-static-v1";
const ALLOWED_CACHES = new Set([PAGES_CACHE, STATIC_CACHE]);

const PRECACHE_ASSETS = [
  "/",
  "/icon-192.png",
  "/icon-512.png",
  "/pdf.worker.min.mjs",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) =>
        Promise.allSettled(
          PRECACHE_ASSETS.map((assetUrl) => cache.add(assetUrl))
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) => key.startsWith("campuskit-") && !ALLOWED_CACHES.has(key)
            )
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

function isStaticAssetPath(pathname) {
  return (
    pathname.startsWith("/_next/static/") ||
    pathname === "/pdf.worker.min.mjs" ||
    pathname === "/icon-192.png" ||
    pathname === "/icon-512.png" ||
    pathname === "/manifest.webmanifest" ||
    /\.(?:png|svg|ico|webp|woff2?|css|mjs|js)$/i.test(pathname)
  );
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // NEVER intercept or cache cross-origin requests (e.g. generativelanguage.googleapis.com)
  if (url.origin !== self.location.origin) {
    return;
  }

  const acceptHeader = request.headers.get("accept") || "";
  const isNavigation =
    request.mode === "navigate" || acceptHeader.includes("text/html");

  if (isNavigation) {
    // Network-first with cache fallback for HTML navigation requests
    event.respondWith(
      fetch(request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.ok) {
            const copy = networkResponse.clone();
            caches
              .open(PAGES_CACHE)
              .then((cache) => cache.put(request, copy))
              .catch(() => {});
          }
          return networkResponse;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) return cached;
          const fallbackRoot = await caches.match("/");
          if (fallbackRoot) return fallbackRoot;
          return new Response("Offline — please reconnect to load this page.", {
            status: 503,
            headers: { "Content-Type": "text/plain; charset=utf-8" },
          });
        })
    );
    return;
  }

  if (isStaticAssetPath(url.pathname)) {
    // Stale-while-revalidate for same-origin static assets
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then((networkResponse) => {
            if (networkResponse && networkResponse.ok) {
              cache.put(request, networkResponse.clone()).catch(() => {});
            }
            return networkResponse;
          })
          .catch(() => null);

        if (cached) {
          event.waitUntil(networkPromise);
          return cached;
        }

        const fresh = await networkPromise;
        return (
          fresh ||
          new Response("", {
            status: 504,
            statusText: "Offline",
          })
        );
      })
    );
  }
});
