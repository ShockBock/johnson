// The service worker: keeps the app itself for use without a connection, and answers api/... in place of the game's local server.
import { box } from "./box.js";
import { Device } from "./device.js";

const VERSION = "dev", FILES = [];   // filled in by tools/build_android.js; without them nothing is kept, so that edits show up on reload
const CACHE = "johnson-android-" + VERSION, HOME = new URL("./", self.location), API = HOME.pathname + "api/", SITE = new URL("../", HOME);
const device = new Device(box, act => navigator.locks.request("johnson-android", act));

self.addEventListener("install", e => { if (FILES.length) e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(new URL(f, SITE), { cache: "no-cache" }))))); });
self.addEventListener("activate", e => e.waitUntil((async () => {
  for (const name of await caches.keys()) if (name.startsWith("johnson-android-") && name !== CACHE) await caches.delete(name);
  await self.clients.claim();
})()));
self.addEventListener("message", e => { if (e.data === "update") self.skipWaiting(); });
self.addEventListener("sync", e => e.waitUntil(device.now()));   // there is a connection again

async function answer(e, url) {
  const { request } = e, data = request.method === "POST" ? new Uint8Array(await request.arrayBuffer()) : null;
  const { status, kind, body } = await device.answer(request.method, url.pathname.slice(API.length), url.search, data);
  if (data) { try { await self.registration.sync?.register("johnson"); } catch { /* not in this browser */ } }
  return new Response(body, { status, headers: { "Content-Type": kind, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith(API)) {
    const done = answer(e, url);
    e.respondWith(done);
    e.waitUntil(done.then(() => device.busy));   // stay awake until it is on GitHub
  } else if (FILES.length && e.request.method === "GET") {
    e.respondWith(caches.open(CACHE).then(c => c.match(e.request.mode === "navigate" && url.pathname === HOME.pathname ? new URL("index.html", HOME) : e.request, { ignoreSearch: true })).then(r => r ?? fetch(e.request)));
  }
});
