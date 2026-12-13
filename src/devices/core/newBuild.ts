// After a deploy GitHub Pages holds only the new build. A page of the old one — open since, or served by the old service
// worker on the next visit — then fails to fetch its lazy chunk (the Firebase code): the account would neither sync nor
// sign in until a reload. So the page reloads into the new build, once a session, as soon as the new worker has it.
const KEY = 'smd-new-build' // sessionStorage: reloaded into a new build already

export function watchNewBuild(reload: () => void): void {
  const sw = globalThis.navigator?.serviceWorker
  if (!sw) return
  let failed = false
  const once = () => {
    if (sessionStorage.getItem(KEY) === '1') return
    sessionStorage.setItem(KEY, '1')
    reload()
  }
  sw.addEventListener('controllerchange', () => failed && once())
  globalThis.addEventListener('vite:preloadError', async () => {
    if (failed || navigator.onLine === false) return // with no network the cloud's own retry waits for it
    failed = true
    const r = await sw.getRegistration().catch(() => undefined)
    await r?.update().catch(() => {})
    if (r && !r.installing && !r.waiting) once() // no newer worker on its way: it is this page that is old
  })
}
