import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import type { Point } from '../history'
import type { CloudApi, CloudBackend, CloudUser, Live } from './cloud'
import type { CloudDay } from './days'
import { fnv, type CloudKeys } from './sync'

// The browser's own days of history: what dumpDays hands out and what saveHistory was given.
const hist = vi.hoisted(() => ({ days: {} as Record<string, unknown>, saved: [] as [string, unknown[]][], broken: false }))
vi.mock('../history', async (importOriginal) => ({
  isPoint: (await importOriginal<typeof import('../history')>()).isPoint,
  dumpDays: async () => {
    if (hist.broken) throw new DOMException('QuotaExceededError') // the disk full: IndexedDB refuses
    return hist.days
  },
  saveHistory: async (id: string, points: unknown[]) => void hist.saved.push([id, points]),
}))

const MIN = 60_000
const at = (h: number, m: number) => new Date(2026, 11, 11, h, m).getTime()
const p = (t: number): Point => ({ t, soc: 50, inW: 0, outW: 10, grid: false })
const USER: CloudUser = { uid: 'u1', email: 'me@example.com' }
const live = (t: number): Live => ({ t, s: [410, 170], c: null, p: p(t) })

function fakeStorage(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init))
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    key: (i: number) => [...m.keys()][i] ?? null,
    get length() {
      return m.size
    },
  }
}

/**
 * The account in memory. `fail` makes the next calls of that kind throw; `hang` makes writes wait for ever (Firestore
 * keeps a write with no network and never answers); `gate` holds the reading of keys until it resolves, `liveGate` the
 * writing of a live document.
 */
function fakeCloud(keys: CloudKeys = {}, days: CloudDay[] = []) {
  let watcher: ((station: string, l: Live) => void) | null = null
  const calls = { writeKey: [] as { key: string; v: string; at: number }[], addPoints: [] as [string, Point[]][], writeLive: [] as [string, Live][], watch: 0, unwatch: 0, signOut: 0, load: 0 }
  const fail: { read?: Error; add?: Error; load?: Error; live?: Error; hang?: boolean; gate?: Promise<void>; liveGate?: Promise<void> } = {}
  const api: CloudApi = {
    readKeys: async () => {
      await fail.gate
      if (fail.read) throw fail.read
      return keys
    },
    writeKey: async (key, v, t) => {
      calls.writeKey.push({ key, v, at: t })
      if (fail.hang) await new Promise(() => {})
    },
    readDays: async () => days,
    addPoints: async (key, points) => {
      if (fail.add) throw fail.add
      calls.addPoints.push([key, points])
    },
    writeLive: async (station, l) => {
      calls.writeLive.push([station, l])
      await fail.liveGate
      if (fail.live) throw fail.live
    },
    watchLive: (cb) => {
      calls.watch++
      watcher = cb
      return () => {
        calls.unwatch++
        watcher = null
      }
    },
  }
  const backend: CloudBackend = { ready: async () => USER, signIn: async () => USER, signOut: async () => void calls.signOut++, api: () => api }
  const load = async () => {
    calls.load++
    if (fail.load) throw fail.load
    return backend
  }
  /** The cloud tells its watchers a live document changed. */
  const emit = (station: string, l: Live) => watcher?.(station, l)
  return { load, calls, fail, emit }
}

let local: ReturnType<typeof fakeStorage>
let session: ReturnType<typeof fakeStorage>
let reload: ReturnType<typeof vi.fn<() => void>>
let recording = false
const listeners: Record<string, () => void> = {}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(at(10, 3))
  local = fakeStorage()
  session = fakeStorage()
  reload = vi.fn<() => void>()
  recording = false
  free = async () => false
  hist.days = {}
  hist.saved = []
  hist.broken = false
  vi.stubGlobal('localStorage', local)
  vi.stubGlobal('sessionStorage', session)
  vi.stubGlobal('navigator', { onLine: true })
  vi.stubGlobal('addEventListener', (type: string, fn: () => void) => (listeners[type] = fn))
})
afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** The module afresh, as on a new page load. */
async function page() {
  vi.resetModules()
  return import('./cloud')
}
// free: resolves once nothing is being changed on the page, true — it had to wait.
let free: () => Promise<boolean>
const deps = () => ({ recording: () => recording, reload, free: () => free() })

describe('cloud', () => {
  test('no keys for Firebase: nothing is loaded, the card is off', async () => {
    const c = await page()
    await c.startCloud(null, deps())
    expect(c.cloud.state.value).toBe('off')
  })

  test('never signed in here: the Firebase code is not even loaded', async () => {
    const f = fakeCloud()
    const c = await page()
    await c.startCloud(f.load, deps())
    expect(f.calls.load).toBe(0)
    expect(c.cloud.state.value).toBe('out')
  })

  test('signing in on a fresh device takes the cloud settings and reloads once a session', async () => {
    local.setItem('smd-queue', '3.1')
    const f = fakeCloud({ 'smd-queue': { v: '1.2', at: 5 } })
    const c = await page()
    await c.startCloud(f.load, deps())
    await c.signIn()
    expect(local.getItem('smd-queue')).toBe('1.2')
    expect(local.getItem('smd-cloud-on')).toBe('1')
    expect(local.getItem('smd-cloud-email')).toBe('me@example.com')
    expect(c.cloud.state.value).toBe('on')
    expect(c.cloud.email.value).toBe('me@example.com')
    expect(reload).toHaveBeenCalledTimes(1)
    // The reloaded page finds a change again (say, a module rewrote the value): no second reload this session.
    local.setItem('smd-queue', '3.1')
    local.removeItem('smd-cloud-sent')
    const again = await page()
    await again.startCloud(f.load, deps())
    expect(local.getItem('smd-queue')).toBe('1.2')
    expect(reload).toHaveBeenCalledTimes(1)
  })

  test('opened again in the same session, new settings from the cloud reload it too: the modules must not write the old ones back', async () => {
    local.setItem('smd-cloud-on', '1')
    const c = await page()
    await c.startCloud(fakeCloud({ 'smd-queue': { v: '1.2', at: 5 } }).load, deps())
    expect(reload).toHaveBeenCalledTimes(1)
    const again = await page() // F5, after the phone changed the queue
    await again.startCloud(fakeCloud({ 'smd-queue': { v: '2.1', at: 9 } }).load, deps())
    expect(local.getItem('smd-queue')).toBe('2.1')
    expect(reload).toHaveBeenCalledTimes(2)
  })

  test('while the page is being edited nothing is taken and nothing reloads it; after it — what is in the cloud by then', async () => {
    local.setItem('smd-cloud-on', '1')
    local.setItem('smd-queue', '3.1')
    const cloudKeys = { 'smd-queue': { v: '1.2', at: 5 } }
    const f = fakeCloud(cloudKeys)
    let done = () => {}
    let editing = true
    free = () => (editing ? new Promise((r) => (done = () => ((editing = false), r(true)))) : Promise.resolve(false))
    const c = await page()
    void c.startCloud(f.load, deps())
    await vi.advanceTimersByTimeAsync(11 * 60_000) // two turns of the 5-minute timer meanwhile
    expect(local.getItem('smd-queue')).toBe('3.1')
    expect(reload).not.toHaveBeenCalled()
    cloudKeys['smd-queue'] = { v: '2.2', at: 6 }
    done()
    await vi.advanceTimersByTimeAsync(1000)
    expect(local.getItem('smd-queue')).toBe('2.2')
    expect(reload).toHaveBeenCalledTimes(1)
  })

  test('minutes that came in while the page is being edited reload it after', async () => {
    local.setItem('smd-cloud-on', '1')
    const f = fakeCloud({}, [{ key: 'history:A:2026-12-11', points: [p(at(9, 0))] }])
    let done = () => {}
    let calls = 0
    free = () => (calls++ ? new Promise((r) => (done = () => r(true))) : Promise.resolve(false)) // the edit begins after the keys
    const c = await page()
    void c.startCloud(f.load, deps())
    await vi.advanceTimersByTimeAsync(1000)
    expect(calls).toBe(2)
    expect(reload).not.toHaveBeenCalled()
    done()
    await vi.advanceTimersByTimeAsync(1000)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  test('a device with no station connected keeps accumulated keys to itself', async () => {
    local.setItem('smd-cloud-on', '1')
    local.setItem('smd-cloud-sent', JSON.stringify({ 'smd-days:A': { h: fnv('x'), at: 5 } }))
    local.setItem('smd-days:A', 'y')
    const f = fakeCloud({ 'smd-days:A': { v: 'x', at: 5 } })
    const c = await page()
    await c.startCloud(f.load, deps())
    await vi.advanceTimersByTimeAsync(5 * MIN)
    expect(f.calls.writeKey).toEqual([])
    recording = true
    await vi.advanceTimersByTimeAsync(5 * MIN)
    expect(f.calls.writeKey).toEqual([{ key: 'smd-days:A', v: 'y', at: at(10, 13) }])
  })

  test('missing minutes go both ways at start; days past the week and raw registers stay out', async () => {
    local.setItem('smd-cloud-on', '1')
    hist.days = {
      'history:A:2026-12-11': [p(at(10, 0)), p(at(10, 1))],
      'history:A:2026-11-01': [p(new Date(2026, 10, 1).getTime())],
      'raw:A:2026-12-11': [{ t: at(10, 0), s: [] }],
    }
    const f = fakeCloud({}, [{ key: 'history:A:2026-12-11', points: [p(at(10, 1)), p(at(10, 2))] }])
    const c = await page()
    await c.startCloud(f.load, deps())
    expect(f.calls.addPoints).toEqual([['history:A:2026-12-11', [p(at(10, 0))]]])
    expect(hist.saved).toEqual([['A', [p(at(10, 2))]]])
    expect(reload).toHaveBeenCalledTimes(1)
  })

  test('offline at start: the site goes on, the card says why, it tries again in 5 min', async () => {
    local.setItem('smd-cloud-on', '1')
    vi.stubGlobal('navigator', { onLine: false })
    const f = fakeCloud()
    f.fail.read = new Error('unavailable')
    const c = await page()
    await c.startCloud(f.load, deps())
    expect(c.cloud.state.value).toBe('error')
    expect(c.cloud.error.value).toBe('Немає інтернету — синхронізую, коли з’явиться.')
    vi.stubGlobal('navigator', { onLine: true })
    delete f.fail.read
    await vi.advanceTimersByTimeAsync(5 * MIN)
    expect(c.cloud.state.value).toBe('on')
    expect(c.cloud.error.value).toBe('')
    expect(reload).not.toHaveBeenCalled()
  })

  test('signing out forgets the sync here, keeps the data', async () => {
    local.setItem('smd-queue', '1.2')
    const f = fakeCloud()
    const c = await page()
    await c.startCloud(f.load, deps())
    await c.signIn()
    await c.signOut()
    expect(f.calls.signOut).toBe(1)
    expect(local.getItem('smd-cloud-on')).toBeNull()
    expect(local.getItem('smd-cloud-sent')).toBeNull()
    expect(local.getItem('smd-cloud-email')).toBeNull()
    expect(local.getItem('smd-queue')).toBe('1.2')
    expect(c.cloud.state.value).toBe('out')
    listeners.pagehide() // the page hidden after signing out: still signed out
    await vi.advanceTimersByTimeAsync(0)
    expect(c.cloud.state.value).toBe('out')
  })

  test('what came from the cloud reloads the page even when sending fails afterwards', async () => {
    local.setItem('smd-tariff', '4,32') // only here: goes up after the pull
    const f = fakeCloud({ 'smd-queue': { v: '1.2', at: 5 } })
    f.fail.add = new Error('unavailable')
    hist.days = { 'history:A:2026-12-11': [p(at(10, 0))] }
    const c = await page()
    await c.startCloud(f.load, deps())
    await c.signIn()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  test('recorded minutes go up in one batch every 5 min, at once when the page is hidden; nothing piles up signed out', async () => {
    const f = fakeCloud()
    const c = await page()
    await c.startCloud(f.load, deps())
    c.pushPoint('A', p(at(10, 0))) // signed out: dropped
    await c.signIn()
    c.pushPoint('A', p(at(10, 1)))
    c.pushPoint('A', p(at(10, 2)))
    c.pushPoint('A', p(at(10, 3)))
    expect(f.calls.addPoints).toEqual([])
    await vi.advanceTimersByTimeAsync(5 * MIN)
    expect(f.calls.addPoints).toEqual([['history:A:2026-12-11', [p(at(10, 1)), p(at(10, 2)), p(at(10, 3))]]])
    c.pushPoint('A', p(at(10, 9)))
    listeners.pagehide()
    await vi.advanceTimersByTimeAsync(0)
    expect(f.calls.addPoints.at(-1)).toEqual(['history:A:2026-12-11', [p(at(10, 9))]])
  })

  test('the days of a station removed from the list do not come back from the cloud', async () => {
    local.setItem('smd-cloud-on', '1')
    local.setItem('smd-stations', JSON.stringify([{ id: 'A', driver: 'fossibot-f2400' }]))
    const f = fakeCloud({}, [
      { key: 'history:A:2026-12-11', points: [p(at(10, 1))] },
      { key: 'history:B:2026-12-11', points: [p(at(10, 1))] },
    ])
    const c = await page()
    await c.startCloud(f.load, deps())
    expect(hist.saved).toEqual([['A', [p(at(10, 1))]]])
  })

  test('a minutes exchange that failed at opening is tried again in 5 min, not only at the next visit', async () => {
    local.setItem('smd-cloud-on', '1')
    hist.days = { 'history:A:2026-12-11': [p(at(10, 0))] }
    const f = fakeCloud()
    f.fail.add = new Error('unavailable')
    const c = await page()
    await c.startCloud(f.load, deps())
    expect(c.cloud.state.value).toBe('error')
    delete f.fail.add
    await vi.advanceTimersByTimeAsync(5 * MIN)
    expect(f.calls.addPoints).toEqual([['history:A:2026-12-11', [p(at(10, 0))]]])
    expect(c.cloud.state.value).toBe('on')
  })

  test('a batch that failed goes again with the next one', async () => {
    const f = fakeCloud()
    const c = await page()
    await c.startCloud(f.load, deps())
    await c.signIn()
    c.pushPoint('A', p(at(10, 1)))
    f.fail.add = new Error('unavailable')
    await vi.advanceTimersByTimeAsync(5 * MIN)
    expect(c.cloud.state.value).toBe('error')
    delete f.fail.add
    c.pushPoint('A', p(at(10, 7)))
    await vi.advanceTimersByTimeAsync(5 * MIN)
    expect(f.calls.addPoints).toEqual([['history:A:2026-12-11', [p(at(10, 1)), p(at(10, 7))]]])
    expect(c.cloud.state.value).toBe('on')
  })

  test('someone else’s account: told the cloud is the owner’s only, and signed out', async () => {
    const c = await page()
    const f = fakeCloud()
    f.fail.read = new c.Denied()
    await c.startCloud(f.load, deps())
    await c.signIn()
    expect(f.calls.signOut).toBe(1)
    expect(local.getItem('smd-cloud-on')).toBeNull()
    expect(c.cloud.state.value).toBe('out')
    expect(c.cloud.error.value).toBe('Хмара цього сайту — лише для власника.')
    expect(reload).not.toHaveBeenCalled()
  })

  test('the sign-in window closed: no error, still signed out', async () => {
    const f = fakeCloud()
    const c = await page()
    await c.startCloud(async () => ({ ...(await f.load()), signIn: async () => null }), deps())
    await c.signIn()
    expect(c.cloud.state.value).toBe('out')
    expect(c.cloud.error.value).toBe('')
    expect(local.getItem('smd-cloud-on')).toBeNull()
  })

  test('a failed sign-in or sync says the cloud’s reason', async () => {
    const f = fakeCloud()
    const refused = Object.assign(new Error('x'), { code: 'auth/unauthorized-domain' })
    const c = await page()
    await c.startCloud(async () => ({ ...(await f.load()), signIn: async () => Promise.reject(refused) }), deps())
    await c.signIn()
    expect(c.cloud.error.value).toBe('Не вдалося увійти — спробуйте ще раз. Причина: auth/unauthorized-domain')
    const g = fakeCloud()
    g.fail.read = Object.assign(new Error('x'), { code: 'unavailable' })
    const d = await page()
    await d.startCloud(g.load, deps())
    await d.signIn()
    expect(d.cloud.error.value).toBe('Не вдалося синхронізуватися з хмарою — спробую знову за 5 хв. Причина: unavailable')
  })

  test('an error with no Firebase code still says why: no answer in 30 s, or the browser’s own error', async () => {
    const f = fakeCloud()
    const c = await page()
    await c.startCloud(f.load, deps())
    await c.signIn()
    f.fail.hang = true
    local.setItem('smd-queue', '3.1')
    await vi.advanceTimersByTimeAsync(5 * MIN + 30_000)
    expect(c.cloud.error.value).toBe('Не вдалося синхронізуватися з хмарою — спробую знову за 5 хв. Причина: хмара не відповіла за 30 с')
    const g = fakeCloud()
    g.fail.read = Object.assign(new Error('The quota has been exceeded.'), { name: 'QuotaExceededError' })
    const d = await page()
    await d.startCloud(g.load, deps())
    await d.signIn()
    expect(d.cloud.error.value).toBe('Не вдалося синхронізуватися з хмарою — спробую знову за 5 хв. Причина: QuotaExceededError: The quota has been exceeded.')
  })

  // Found in review: a device whose first sync never came through must not push its defaults over the account.
  test('a fresh device whose first sync failed sends no settings, not when hidden, not on signing out', async () => {
    local.setItem('smd-stations', '[]')
    local.setItem('smd-queue', '3.1')
    const f = fakeCloud({ 'smd-queue': { v: '1.2', at: 5 } })
    f.fail.read = new Error('unavailable')
    const c = await page()
    await c.startCloud(f.load, deps())
    await c.signIn()
    expect(c.cloud.state.value).toBe('error')
    listeners.pagehide()
    await vi.advanceTimersByTimeAsync(0)
    await c.signOut()
    expect(f.calls.writeKey).toEqual([])
  })

  test('a write with no network fails after 30 s instead of hanging, and no second send starts meanwhile', async () => {
    const f = fakeCloud()
    const c = await page()
    await c.startCloud(f.load, deps())
    await c.signIn()
    f.fail.hang = true
    local.setItem('smd-queue', '3.1')
    await vi.advanceTimersByTimeAsync(5 * MIN)
    expect(f.calls.writeKey).toHaveLength(1)
    listeners.pagehide()
    await vi.advanceTimersByTimeAsync(0)
    expect(f.calls.writeKey).toHaveLength(1)
    expect(c.cloud.state.value).toBe('on')
    await vi.advanceTimersByTimeAsync(30_000)
    expect(c.cloud.state.value).toBe('error')
  })

  test('signing out with no network does not hang', async () => {
    const f = fakeCloud()
    const c = await page()
    await c.startCloud(f.load, deps())
    await c.signIn()
    f.fail.hang = true
    local.setItem('smd-queue', '3.1')
    const out = c.signOut()
    await vi.advanceTimersByTimeAsync(3000)
    await out
    expect(c.cloud.state.value).toBe('out')
  })

  test('the Firebase code did not load at opening: tried again in 5 min, and the page reloads once the network is back', async () => {
    local.setItem('smd-cloud-on', '1')
    const f = fakeCloud()
    f.fail.load = new TypeError('Failed to fetch dynamically imported module')
    const c = await page()
    await c.startCloud(f.load, deps())
    expect(c.cloud.state.value).toBe('error')
    listeners.online()
    await vi.advanceTimersByTimeAsync(0)
    expect(reload).toHaveBeenCalledTimes(1)
    delete f.fail.load
    await vi.advanceTimersByTimeAsync(5 * MIN)
    expect(f.calls.load).toBe(2)
    expect(c.cloud.state.value).toBe('on')
  })

  test('minutes older than the week do not come back from the cloud (no reload at every opening)', async () => {
    local.setItem('smd-cloud-on', '1')
    const old = new Date(2026, 11, 4, 9, 0).getTime() // a week ago, before this time of day
    const f = fakeCloud({}, [{ key: 'history:A:2026-12-04', points: [p(old)] }])
    const c = await page()
    await c.startCloud(f.load, deps())
    expect(hist.saved).toEqual([])
    expect(reload).not.toHaveBeenCalled()
  })

  test('signing out while the opening sync waits for the cloud: nothing is written after', async () => {
    local.setItem('smd-cloud-on', '1')
    let open!: () => void
    const f = fakeCloud({ 'smd-queue': { v: '1.2', at: 5 } })
    f.fail.gate = new Promise((r) => (open = r))
    const c = await page()
    const start = c.startCloud(f.load, deps())
    await vi.advanceTimersByTimeAsync(0)
    await c.signOut()
    open()
    await start
    expect(local.getItem('smd-cloud-sent')).toBeNull()
    expect(local.getItem('smd-queue')).toBeNull()
    expect(c.cloud.state.value).toBe('out')
  })

  test('signing out while a send waits for the cloud: its late failure leaves the device signed out, with no error', async () => {
    const f = fakeCloud()
    const c = await page()
    await c.startCloud(f.load, deps())
    await c.signIn()
    f.fail.hang = true
    local.setItem('smd-queue', '3.1')
    await vi.advanceTimersByTimeAsync(5 * MIN)
    const out = c.signOut()
    await vi.advanceTimersByTimeAsync(3000)
    await out
    await vi.advanceTimersByTimeAsync(30_000)
    expect(c.cloud.state.value).toBe('out')
    expect(c.cloud.error.value).toBe('')
  })

  test('signing out while the Firebase code still loads at opening: stays signed out, the cloud too', async () => {
    local.setItem('smd-cloud-on', '1')
    const f = fakeCloud()
    let loaded!: () => void
    const slow = new Promise<void>((r) => (loaded = r))
    const c = await page()
    const start = c.startCloud(async () => (await slow, f.load()), deps())
    await vi.advanceTimersByTimeAsync(0)
    await c.signOut()
    loaded()
    await start
    expect(c.cloud.state.value).toBe('out')
    expect(local.getItem('smd-cloud-on')).toBeNull()
    expect(local.getItem('smd-cloud-email')).toBeNull()
    expect(f.calls.signOut).toBe(1)
  })

  test('the sign-in button under the pointer fetches the Firebase code ahead, once: the click opens the window at once', async () => {
    const f = fakeCloud()
    const c = await page()
    await c.startCloud(f.load, deps())
    c.warmUp()
    c.warmUp()
    await vi.advanceTimersByTimeAsync(0)
    expect(f.calls.load).toBe(1)
    await c.signIn()
    expect(f.calls.load).toBe(1)
    expect(c.cloud.state.value).toBe('on')
  })

  test('the browser’s days unreadable (a full disk): the settings still go up', async () => {
    hist.broken = true
    local.setItem('smd-tariff', '4,32')
    const f = fakeCloud()
    const c = await page()
    await c.startCloud(f.load, deps())
    await c.signIn()
    expect(f.calls.writeKey.map((w) => w.key)).toEqual(['smd-tariff'])
    expect(c.cloud.state.value).toBe('error')
  })
  test('a device signed in before shows its account at once on opening, before the cloud code loads; offline, still the account', async () => {
    local.setItem('smd-cloud-on', '1')
    local.setItem('smd-cloud-email', 'me@example.com')
    const f = fakeCloud()
    f.fail.load = new Error('offline')
    const c = await page()
    const start = c.startCloud(f.load, deps())
    expect([c.cloud.state.value, c.cloud.email.value]).toEqual(['syncing', 'me@example.com'])
    await start
    expect([c.cloud.state.value, c.cloud.email.value]).toEqual(['error', 'me@example.com'])
  })

  test('the minute’s registers go to live at once, not in the batch', async () => {
    const f = fakeCloud()
    const c = await page()
    await c.startCloud(f.load, deps())
    c.pushLive('A', live(at(10, 0))) // signed out: nothing
    await c.signIn()
    c.pushLive('A', live(at(10, 3)))
    await vi.advanceTimersByTimeAsync(0)
    expect(f.calls.writeLive).toEqual([['A', live(at(10, 3))]])
    expect(f.calls.addPoints).toEqual([])
  })

  test('a live write still waiting (no network): later minutes are skipped, not queued, and a failed one leaves the card alone', async () => {
    let answer!: () => void
    const f = fakeCloud()
    const c = await page()
    await c.startCloud(f.load, deps())
    await c.signIn()
    f.fail.liveGate = new Promise((r) => (answer = r))
    c.pushLive('A', live(at(10, 3)))
    await vi.advanceTimersByTimeAsync(MIN)
    c.pushLive('A', live(at(10, 4)))
    await vi.advanceTimersByTimeAsync(MIN)
    expect(f.calls.writeLive).toHaveLength(1)
    expect(c.cloud.state.value).toBe('on')
    answer()
    await vi.advanceTimersByTimeAsync(0)
    f.fail.live = new Error('unavailable')
    c.pushLive('A', live(at(10, 5)))
    await vi.advanceTimersByTimeAsync(0)
    expect(f.calls.writeLive.map(([, l]) => l.t)).toEqual([at(10, 3), at(10, 5)])
    expect(c.cloud.state.value).toBe('on')
    expect(c.cloud.error.value).toBe('')
  })

  test('two stations on one device: a live write still waiting for one does not hold back the other', async () => {
    const f = fakeCloud()
    const c = await page()
    await c.startCloud(f.load, deps())
    await c.signIn()
    f.fail.liveGate = new Promise(() => {})
    c.pushLive('A', live(at(10, 3)))
    c.pushLive('B', live(at(10, 3)))
    c.pushLive('A', live(at(10, 4)))
    await vi.advanceTimersByTimeAsync(0)
    expect(f.calls.writeLive.map(([id]) => id)).toEqual(['A', 'B'])
  })

  test('before the opening sync is through, nothing goes to live', async () => {
    let open!: () => void
    const f = fakeCloud()
    f.fail.gate = new Promise((r) => (open = r))
    const c = await page()
    await c.startCloud(f.load, deps())
    const signing = c.signIn()
    await vi.advanceTimersByTimeAsync(0)
    c.pushLive('A', live(at(10, 3)))
    open()
    await signing
    await vi.advanceTimersByTimeAsync(0)
    expect(f.calls.writeLive).toEqual([])
  })

  test('a live write refused (someone else’s account): signed out and told so', async () => {
    const f = fakeCloud()
    const c = await page()
    await c.startCloud(f.load, deps())
    await c.signIn()
    f.fail.live = new c.Denied()
    c.pushLive('A', live(at(10, 3)))
    await vi.advanceTimersByTimeAsync(0)
    expect(c.cloud.state.value).toBe('out')
    expect(c.cloud.error.value).toBe('Хмара цього сайту — лише для власника.')
  })
  test('signed in: live documents reach the handler', async () => {
    const got: [string, Live][] = []
    const f = fakeCloud()
    const c = await page()
    c.onLive((id, l) => got.push([id, l]))
    await c.startCloud(f.load, deps())
    f.emit('A', live(at(10, 0))) // not signed in: no subscription
    await c.signIn()
    f.emit('A', live(at(10, 3)))
    expect(got).toEqual([['A', live(at(10, 3))]])
  })

  test('a live document the handler cannot read does not stop the others, and a cloud day’s broken minutes are not taken', async () => {
    local.setItem('smd-cloud-on', '1')
    const got: string[] = []
    const f = fakeCloud({}, [{ key: 'history:A:2026-12-11', points: [null, { t: at(10, 1) }, p(at(10, 2))] as Point[] }])
    const c = await page()
    c.onLive((id) => {
      if (id === 'A') throw new TypeError('bad document')
      got.push(id)
    })
    await c.startCloud(f.load, deps())
    expect(() => f.emit('A', live(at(10, 3)))).not.toThrow()
    f.emit('B', live(at(10, 3)))
    expect(got).toEqual(['B'])
    expect(hist.saved).toEqual([['A', [p(at(10, 2))]]])
  })

  test('signed out: the subscription is gone', async () => {
    const got: string[] = []
    const f = fakeCloud()
    const c = await page()
    c.onLive((id) => got.push(id))
    await c.startCloud(f.load, deps())
    await c.signIn()
    await c.signOut()
    f.emit('A', live(at(10, 3)))
    expect(f.calls.unwatch).toBe(1)
    expect(got).toEqual([])
  })

  test('signing in again while signed in (a double click) does not subscribe twice', async () => {
    const f = fakeCloud()
    const c = await page()
    await c.startCloud(f.load, deps())
    await Promise.all([c.signIn(), c.signIn()])
    expect(f.calls.watch).toBe(1)
  })
})
