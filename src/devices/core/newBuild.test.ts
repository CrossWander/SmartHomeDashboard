import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { watchNewBuild } from './newBuild'

type Reg = { installing: object | null; waiting: object | null; update: () => Promise<void> }
let on: Record<string, (() => unknown)[]>
let reg: Reg | undefined
let session: Record<string, string>

beforeEach(() => {
  on = {}
  session = {}
  reg = { installing: null, waiting: null, update: async () => {} }
  const listen = (type: string, cb: () => unknown) => void (on[type] ??= []).push(cb)
  vi.stubGlobal('addEventListener', listen)
  vi.stubGlobal('navigator', { onLine: true, serviceWorker: { addEventListener: listen, getRegistration: async () => reg } })
  vi.stubGlobal('sessionStorage', { getItem: (k: string) => session[k] ?? null, setItem: (k: string, v: string) => (session[k] = v) })
})
afterEach(() => vi.unstubAllGlobals())

const fire = async (type: string) => {
  for (const cb of on[type] ?? []) await cb()
}

test('a deploy took the lazy chunk away: the page reloads into the new build once the new worker takes it', async () => {
  const reload = vi.fn()
  watchNewBuild(reload)
  reg = { installing: {}, waiting: null, update: async () => {} }
  await fire('vite:preloadError')
  expect(reload).not.toHaveBeenCalled()
  await fire('controllerchange')
  expect(reload).toHaveBeenCalledTimes(1)
})

test('the new worker already took the page: reloaded at once, and only once a session', async () => {
  const reload = vi.fn()
  watchNewBuild(reload)
  await fire('vite:preloadError')
  expect(reload).toHaveBeenCalledTimes(1)
  watchNewBuild(reload) // the page after the reload, failing again
  await fire('vite:preloadError')
  expect(reload).toHaveBeenCalledTimes(1)
})

test('no network, or a worker swap with nothing failed: no reload', async () => {
  const reload = vi.fn()
  watchNewBuild(reload)
  await fire('controllerchange')
  vi.stubGlobal('navigator', { onLine: false, serviceWorker: { getRegistration: async () => reg } })
  await fire('vite:preloadError')
  expect(reload).not.toHaveBeenCalled()
})
