import { afterEach, describe, expect, test, vi } from 'vitest'
import { keepScreenOn, type Awake } from './wakeLock'

// A page and a browser lock stand-in: release() drops the lock as the browser does when the page is hidden.
function browser({ refuseFirst = false } = {}) {
  const page = Object.assign(new EventTarget(), { visibilityState: 'visible' })
  const locks: (EventTarget & { release: () => Promise<void> })[] = []
  const request = vi.fn(async () => {
    if (refuseFirst && !request.mock.calls.slice(1).length) throw new DOMException('not allowed', 'NotAllowedError')
    const lock = Object.assign(new EventTarget(), { release: vi.fn(async () => void lock.dispatchEvent(new Event('release'))) })
    locks.push(lock)
    return lock
  })
  vi.stubGlobal('document', page)
  vi.stubGlobal('navigator', { wakeLock: { request } })
  const states: Awake[] = []
  const show = async () => {
    page.dispatchEvent(new Event('visibilitychange'))
    await vi.waitFor(() => undefined)
  }
  return { page, locks, request, states, show, track: (a: Awake) => states.push(a) }
}
const settle = () => new Promise((r) => setTimeout(r, 0))

describe('keepScreenOn', () => {
  afterEach(() => vi.unstubAllGlobals())

  test('keeps the screen on once started', async () => {
    const b = browser()
    keepScreenOn(b.track)
    await settle()
    expect(b.request).toHaveBeenCalledWith('screen')
    expect(b.states).toEqual(['on'])
  })

  test('the lock the browser dropped while the page was hidden is asked again when the page is shown', async () => {
    const b = browser()
    keepScreenOn(b.track)
    await settle()
    await b.locks[0].release() // the page was hidden
    await b.show()
    await settle()
    expect(b.request).toHaveBeenCalledTimes(2)
    expect(b.states).toEqual(['on', 'off', 'on'])
  })

  test('not asked again while the lock is held', async () => {
    const b = browser()
    keepScreenOn(b.track)
    await settle()
    await b.show()
    await settle()
    expect(b.request).toHaveBeenCalledTimes(1)
  })

  test('stopping lets the lock go and asks no more', async () => {
    const b = browser()
    const k = keepScreenOn(b.track)
    await settle()
    k.stop()
    await settle()
    expect(b.locks[0].release).toHaveBeenCalled()
    await b.show()
    await settle()
    expect(b.request).toHaveBeenCalledTimes(1)
    expect(b.states).toEqual(['on'])
  })

  test('a refused lock is off, and a tap asks again', async () => {
    const b = browser({ refuseFirst: true })
    const k = keepScreenOn(b.track)
    await settle()
    expect(b.states).toEqual(['off'])
    k.retry()
    await settle()
    expect(b.states).toEqual(['off', 'on'])
  })

  test('a browser that cannot keep the screen on says so', () => {
    vi.stubGlobal('navigator', {})
    vi.stubGlobal('document', new EventTarget())
    const states: Awake[] = []
    keepScreenOn((a) => states.push(a))
    expect(states).toEqual(['unsupported'])
  })
})
