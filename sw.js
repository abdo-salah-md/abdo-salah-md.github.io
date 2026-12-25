/* ميزان يومي — Service Worker
   يحفظ هيكل التطبيق للعمل دون اتصال، ويحدّث بأمان.
   مهم: طلبات الصوت تأتي بـ Range؛ الرد عليها بملف كامل (200) يوقف
   التشغيل في متصفحات كثيرة، فنقطع الجزء المطلوب ونرد 206. */
const CACHE = "mizan-shell-v1.1";
const RUNTIME = "mizan-runtime-v1.1";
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
  "./assets/bg/desk-lamp.webp",
  "./assets/bg/reading-nook.webp",
  "./assets/bg/study-desk.webp",
  "./assets/bg/reading-corner.webp",
  "./assets/bg/library-aisle.webp",
  "./assets/bg/sunlit-library.webp",
  "./assets/bg/morning-desk.webp",
  "./assets/bg/window-desk.webp",
  "./assets/bg/forest-canopy.webp",
  "./assets/bg/leaves.webp",
  "./assets/adhan/adhan-abdel-baset.mp3",
  "./assets/adhan/adhan-minshawi.mp3",
  "./assets/adhan/adhan-mostafa-ismail.mp3",
  "./assets/adhan/adhan-husary.mp3",
  "./assets/adhan/adhan-al-banna.mp3",
  "./assets/adhan/adhan-mohamed-rifaat.mp3",
  "./assets/adhan/adhan-naqshabandi.mp3",
  "./assets/sounds/pomodoro-start.mp3",
  "./assets/sounds/pomodoro-end.mp3",
  "./assets/sounds/pomodoro-break.mp3",
  "./assets/sounds/pomodoro-break-end.mp3",
  "./assets/sounds/pomodoro-alert.mp3",
  "./assets/sounds/pomodoro-tick.mp3"
];

self.addEventListener("install", (event) => {
  self.skipWaiting();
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

/* رد 206 بجزء من الملف الكامل المحفوظ، كما يطلب مشغّل الصوت */
async function rangeResponse(req, full) {
  const range = req.headers.get("range");
  if (!range) return full;
  const buf = await full.clone().arrayBuffer();
  const total = buf.byteLength;
  const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  if (!m) return full;
  let start, end;
  if (m[1] === "") { // bytes=-N : آخر N بايت
    const n = parseInt(m[2], 10);
    if (!n) return full;
    start = Math.max(0, total - n); end = total - 1;
  } else {
    start = parseInt(m[1], 10);
    end = m[2] === "" ? total - 1 : Math.min(parseInt(m[2], 10), total - 1);
  }
  if (start > end || start >= total) {
    return new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + total } });
  }
  const headers = new Headers(full.headers);
  headers.set("Content-Range", "bytes " + start + "-" + end + "/" + total);
  headers.set("Content-Length", String(end - start + 1));
  headers.set("Accept-Ranges", "bytes");
  return new Response(buf.slice(start, end + 1), { status: 206, headers });
}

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

  // باقي ملفات التطبيق: الكاش أولاً ثم الشبكة مع الحفظ،
  // مع قطع Range للصوت حتى يشتغل من الكاش ودون اتصال
  if (url.origin === self.location.origin) {
    event.respondWith((async () => {
      const hit = await caches.match(req, { ignoreSearch: true });
      if (hit) return rangeResponse(req, hit);
      const res = await fetch(req);
      if (res.ok && res.status === 200) {
        const copy = res.clone();
        caches.open(RUNTIME).then((c) => c.put(req, copy));
        return rangeResponse(req, res);
      }
      return res;
    })());
  }
});
