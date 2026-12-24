// The service worker: keeps the site's files for offline, as the generated one did, but keeps no empty or failed file.
// GitHub Pages once handed out the page and its script empty for minutes after a deploy (2026-12-13); the old worker
// kept them and showed a white page until the next release. Now such an install fails (the version before keeps
// working, and the next visit tries again), and an empty file kept by the old worker is fetched again.
import { clientsClaim } from 'workbox-core'
import { addPlugins, cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute, type PrecacheEntry } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'

declare let self: { __WB_MANIFEST: (string | PrecacheEntry)[]; skipWaiting(): Promise<void> }

// A file worth keeping: it came whole (GitHub's empty ones came with 200 OK). blob() does not read the body into memory.
const whole = async (r: Response) => r.ok && (await r.clone().blob()).size > 0
addPlugins([
  { cacheWillUpdate: async ({ response }) => ((await whole(response)) ? response : null) },
  // An empty one already kept counts as missing: at install it is fetched again under the same key, and a page asking
  // for it gets the network's.
  { cachedResponseWillBeUsed: async ({ cachedResponse }) => (cachedResponse && (await whole(cachedResponse)) ? cachedResponse : null) },
])
precacheAndRoute(self.__WB_MANIFEST)
cleanupOutdatedCaches()
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html'), { denylist: [/\.txt$/] })) // the licences open as they are
// The font of a palette (skins/look.ts) is not among them: it is fetched when the palette is first chosen, and kept.
registerRoute(
  ({ url, sameOrigin }) => sameOrigin && url.pathname.endsWith('.woff2'),
  async ({ request }) => {
    const kept = await caches.open('smd-fonts').catch(() => null)
    const hit = await kept?.match(request)
    if (hit) return hit
    const r = await fetch(request)
    if (await whole(r)) await kept?.put(request, r.clone()).catch(() => {}) // a full disk: shown, not kept
    return r
  },
)
// A new version takes over at once (registerType autoUpdate): a page left white by a bad one heals on the next reload.
void self.skipWaiting()
clientsClaim()
