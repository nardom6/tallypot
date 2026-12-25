// Each release is stored as one complete set, then swapped in whole, so old and new files never mix. VERSION is written by tools/build_data.py.
const VERSION = "99e4da8ed904", CACHE = "tallypot-" + VERSION;
const FILES = ["./", "index.html", "manifest.webmanifest", "css/app.css", "js/boot.js", "js/app.js", "js/store.js", "js/engine.js", "js/importer.js", "js/art.js", "js/ui.js", "data/catalog.json", "fonts/bricolage.woff2", "fonts/figtree.woff2", "icons/icon.svg", "icons/icon-192.png", "icons/icon-512.png"];
/** One file, whole, with a time limit and retries, so a stalled connection can't leave the offline copy half made. */
async function get(file, tries = 4) {
  try {
    const r = await fetch(new Request(file, { cache: "reload" }), { signal: AbortSignal.timeout(tries > 2 ? 6000 : 25000) });
    if (!r.ok) throw new Error(file + " " + r.status);
    return new Response(await r.arrayBuffer(), { headers: { "Content-Type": r.headers.get("Content-Type") || "" } });
  } catch (e) { if (tries <= 1) throw e; await new Promise(f => setTimeout(f, 400)); return get(file, tries - 1); }
}
async function install() {
  const got = [], queue = FILES.map((f, i) => [f, i]);
  await Promise.all([1, 2, 3, 4].map(async () => { for (let q; (q = queue.shift());) got[q[1]] = await get(q[0]); }));
  const c = await caches.open(CACHE);
  await Promise.all(FILES.map((f, i) => c.put(f, got[i])));
  await self.skipWaiting();
}
self.addEventListener("install", e => e.waitUntil(install()));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("tallypot-") && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url), root = new URL("./", self.registration.scope);
  if (e.request.method !== "GET" || u.origin !== location.origin || u.pathname.startsWith(root.pathname + "api/")) return;
  const page = e.request.mode === "navigate" && (u.pathname === root.pathname || u.pathname === root.pathname + "index.html");
  // The page itself is asked for without its query, so text shared to the app is never sent to the host.
  const key = page ? root.href : u.origin + u.pathname;
  e.respondWith(caches.open(CACHE).then(c => c.match(key)).then(kept => kept || fetch(page ? key : e.request)));
});
