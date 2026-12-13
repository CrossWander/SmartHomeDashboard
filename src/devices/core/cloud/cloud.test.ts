import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import type { Point } from '../history'
import type { CloudApi, CloudBackend, CloudUser } from './cloud'
import type { CloudDay } from './days'
import { fnv, type CloudKeys } from './sync'

// The browser's own days of history: what dumpDays hands out and what saveHistory was given.
const hist = vi.hoisted(() => ({ days: {} as Record<string, unknown>, saved: [] as [string, unknown[]][], broken: false }))
vi.mock('../history', () => ({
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
 * keeps a write with no network and never answers); `gate` holds the reading of keys until it resolves.
 */
function fakeCloud(keys: CloudKeys = {}, days: CloudDay[] = []) {
  const calls = { writeKey: [] as { key: string; v: string; at: number }[], addPoints: [] as [string, Point[]][], signOut: 0, load: 0 }
  const fail: { read?: Error; add?: Error; load?: Error; hang?: boolean; gate?: Promise<void> } = {}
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
  }
  const backend: CloudBackend = { ready: async () => USER, signIn: async () => USER, signOut: async () => void calls.signOut++, api: () => api }
  const load = async () => {
    calls.load++
    if (fail.load) throw fail.load
    return backend
  }
  return { load, calls, fail }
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
const deps = () => ({ recording: () => recording, reload })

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
})
