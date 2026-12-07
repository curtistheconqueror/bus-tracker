/* Bumped whenever CORE_PAGES changes, AND whenever the CONTENTS of a CORE_FILE
   change. The activate handler deletes every cache under the old name, which is
   the only thing that clears the dead hashed asset files left behind by earlier
   releases — each build renames every chunk, so without a bump the old ones sit
   on the phone forever, never requested and never removed. The cost is one
   re-download of the shell, online, on first launch after an update.

   The contents half of that rule is not theoretical: these files are served
   cache-first and keep their NAMES across releases, unlike the hashed chunks.
   A new icon or a changed manifest under an unbumped name is a file the phone
   already holds and will never ask for again. */
const CACHE_NAME = "pace-bus-tracker-shell-v9";
/* The previous worker uses CacheStorage.match across cache names. Give the
   staged responses private keys so it cannot serve one before activation. */
function cacheKey(input) {
  const url = new URL(input, self.location.origin);
  return "/.fleetstep-cache/" + CACHE_NAME + url.pathname + url.search;
}
/* The icons are here so a phone that first opens the app in a bay with no
   signal still has them, and because the fetch handler below serves anything
   in this list cache-first. */
const CORE_FILES = ["/manifest.webmanifest", "/favicon.svg", "/apple-touch-icon.png", "/icon-192.png", "/icon-512.png", "/icon-maskable-512.png"];
/* Every page the app has. Fleet Campaigns was missing until Version 137, so a
   phone that had never opened it while online got nothing when it lost signal
   in a bay — which is the one situation this whole file exists for. Settings
   is a page now too, and one somebody may well open for the first time in a
   bay to turn a theme on.

   INCIDENTS and SHOP TALK are here for a sharper version of the same reason.
   Somebody reaching for the incident form has just been hurt, and somebody
   posting a hazard is standing next to it — neither is going to walk out to
   the yard for signal first, and a blank page at that moment is the report
   never getting written. */
const CORE_PAGES = ["/", "/down-sheet", "/defect-log", "/fixed-repairs", "/lists", "/incidents", "/shop-talk", "/settings"];

/* THE PAGE LOOP IS ALL-OR-NOTHING ON PURPOSE, and the asset loop below is not.
   That asymmetry reads like an oversight and is the thing holding this file up.

   A rejected page fetch or non-OK status rejects the install:
   skipWaiting never runs, the worker never activates, and the browser tries
   again on the next load, because register() runs on every map load. So the
   worker only ever activates holding a COMPLETE shell. Soften it -- catch per
   page and carry on -- and a worker activates holding whatever it managed, the
   install never re-runs (installs re-run on a script byte change, nothing
   else), and `activate` keeps every cache under CACHE_NAME rather than
   clearing it. The gap is then permanent for every page the person never
   happens to open while online, which is precisely the phone this file was
   written for. The navigate handler is network-first and does cache each page
   as it is visited, so the hole heals for pages somebody walks to online --
   and never for the ones they do not, which is the whole job.

   Assets are different and are allSettled for a reason: a missing chunk is
   re-fetched by the page that needs it, and losing one is not losing a page.

   This was softened once, in the belief that one bad fetch costing seven good
   pages was a bug. It is the price of atomicity, and atomicity is what makes
   an offline shell trustworthy. Reverted. */
async function cacheAppShell() {
  const assets = new Set(CORE_FILES);
  const pages = await Promise.all(CORE_PAGES.map(async path => {
    const page = await fetch(new Request(path, { cache: "reload" }));
    if (!page.ok) throw new Error("Could not cache required page " + path + " (HTTP " + page.status + ")");
    const html = await page.clone().text();
    for (const match of html.matchAll(/(?:href|src)="(\/assets\/[^"?#]+(?:\?[^"#]*)?)"/g)) assets.add(match[1]);
    return [path, page];
  }));
  const cache = await caches.open(CACHE_NAME);
  await Promise.all(pages.map(([path, page]) => cache.put(cacheKey(path), page)));
  await Promise.allSettled([...assets].map(async url => {
    const response = await fetch(url, { cache: "reload" });
    if (response.ok) await cache.put(cacheKey(url), response);
  }));
}
self.addEventListener("install", event => {
  event.waitUntil(cacheAppShell().then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith("pace-bus-tracker-shell-") && name !== CACHE_NAME).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    respondAndCache(event, async cacheOnline => {
      try {
        const response = await fetch(request);
        cacheOnline(url.pathname, response);
        return response;
      } catch {
        const cache = await caches.open(CACHE_NAME);
        return (await cache.match(cacheKey(url.pathname))) || (await cache.match(cacheKey("/"))) || Response.error();
      }
    });
    return;
  }

  if (["script", "style", "image", "font"].includes(request.destination) || CORE_FILES.includes(url.pathname)
      || url.pathname.startsWith("/offline-sheet-ocr-v1/")) {
    respondAndCache(event, async cacheOnline => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(cacheKey(request.url));
      if (cached) return cached;
      const response = await fetch(request);
      cacheOnline(request.url, response);
      return response;
    });
  }
});

function respondAndCache(event, read) {
  let write;
  const response = read((url, online) => {
    if (!online.ok) return;
    const copy = online.clone();
    write = caches.open(CACHE_NAME).then(cache => cache.put(cacheKey(url), copy)).catch(() => {});
  });
  event.respondWith(response);
  // Let online delivery proceed while keeping the worker alive for the cache write.
  event.waitUntil(response.then(() => write, () => {}));
}
