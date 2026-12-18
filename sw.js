/* ميزان يومي — Service Worker
   يحفظ هيكل التطبيق للعمل دون اتصال، ويحدّث بأمان:
   النسخة الجديدة تنتظر حتى يوافق المستخدم من داخل التطبيق. */
const CACHE = "mizan-shell-v9";
const RUNTIME = "mizan-runtime-v7";
const SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./assets/icons/icon-192.png",
  "./assets/icons/icon-512.png",
  "./assets/icons/maskable-512.png",
  "./assets/icons/apple-touch-icon.png",
  "./assets/hero-today.webp",
  "./assets/hero-prayer.webp",
  "./assets/hero-study.webp",
  "./assets/hero-culture.webp",
  "./assets/hero-goals.webp",
  "./assets/hero-balance.webp",
  "./assets/info-data.js",
  "./assets/quran-data.js",
  "./assets/adhan.mp3"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      Promise.allSettled(SHELL.map((url) => cache.add(url)))
    )
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== RUNTIME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // الطقس والبيانات الحية: الشبكة أولاً، ولا تُحفظ في كاش الهيكل
  if (url.hostname.includes("open-meteo.com")) return;

  // التنقّل: الشبكة أولاً لتحديث الصفحة، والكاش بديل دون اتصال
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put("./index.html", copy));
          return res;
        })
        .catch(() => caches.match("./index.html", { ignoreSearch: true }))
    );
    return;
  }

  // الخطوط: كاش مع تحديث في الخلفية
  if (url.hostname.includes("fonts.googleapis.com") || url.hostname.includes("fonts.gstatic.com")) {
    event.respondWith(
      caches.open(RUNTIME).then(async (cache) => {
        const hit = await cache.match(req);
        const net = fetch(req).then((res) => { cache.put(req, res.clone()); return res; }).catch(() => hit);
        return hit || net;
      })
    );
    return;
  }

  // باقي ملفات التطبيق: الكاش أولاً ثم الشبكة مع الحفظ
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(req, { ignoreSearch: true }).then((hit) => {
        if (hit) return hit;
        return fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(RUNTIME).then((c) => c.put(req, copy));
          }
          return res;
        });
      })
    );
  }
});
