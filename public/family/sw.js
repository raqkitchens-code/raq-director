// عيلة راق: نسخة من غير نت. طلبات من نفس الموقع بس، والتطبيق مش بيكلم أي سيرفر تاني.
const CACHE = "raq-family-v4"
const SHELL = ["/family/", "/family/index.html", "/family/style.css", "/family/app.js", "/family/defaults.js", "/family/manifest.webmanifest", "/family/icon.svg", "/family/icon-192.png"]

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)))
  self.skipWaiting()
})

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("raq-family") && k !== CACHE).map((k) => caches.delete(k)))))
  self.clients.claim()
})

self.addEventListener("fetch", (e) => {
  const req = e.request
  const url = new URL(req.url)
  if (req.method !== "GET" || url.origin !== self.location.origin || !url.pathname.startsWith("/family/")) return
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)) }
        return res
      })
      .catch(() => caches.match(req).then((r) => r || caches.match("/family/"))),
  )
})
