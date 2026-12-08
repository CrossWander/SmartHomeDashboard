import { afterEach, describe, expect, test, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { status } from '../fossibot/fixtures'
import { learned, ownNow, ownSamples, sampleOf, watchOwnDraw } from './ownDraw'
import type { Station } from './station'

// 80 % with 50 W out and 33 h left: ~50 W from the battery... plus what the station spends itself.
const off = status({ soc: 80, outTotal: 50, minutesLeft: 1640, outputs: { usb: true, dc: false, ac: false, light: false } })

describe('learned', () => {
  test('nothing until ten minutes are recorded; then the middle of them, not thrown by a jumpy one', () => {
    expect(learned([8, 8, 8, 8, 8, 8, 8, 8, 8])).toBeNull()
    expect(learned([8, 9, 7, 8, 40, 8, 9, 7, 8, 8])).toBe(8)
  })
})

describe('sampleOf', () => {
  test('what the station spends itself, only while it runs from the battery', () => {
    expect(sampleOf(off, 2048)).toBe(10) // 80 % of 2048 Wh over 1640 min ≈ 60 W, 50 W of it out
    expect(sampleOf({ ...off, gridHz: 50 }, 2048)).toBeNull()
  })
})

describe('watchOwnDraw', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  test('a sample a minute at most, kept in the browser apart for sockets on and off', async () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 8, 18, 0).getTime() })
    const mem = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v) })
    let sockets: boolean | undefined = false
    const st = { status: ref(null), state: ref('connected'), driver: { id: 'test-model', capacityWh: 2048, acOn: () => sockets } }
    effectScope(true).run(() => watchOwnDraw(st as unknown as Station))
    st.status.value = off as never
    await nextTick()
    st.status.value = { ...off } as never
    await nextTick()
    expect(ownSamples('test-model', false).value).toEqual([10])
    vi.advanceTimersByTime(61_000)
    sockets = true
    st.status.value = { ...off } as never
    await nextTick()
    expect(ownSamples('test-model', false).value).toEqual([10])
    expect(ownSamples('test-model', true).value).toEqual([10])
    expect(JSON.parse(mem.get('smd-own-no-sockets-test-model')!)).toEqual([10])
    expect(JSON.parse(mem.get('smd-own-sockets-test-model')!)).toEqual([10])
    vi.advanceTimersByTime(61_000)
    sockets = undefined // a driver that cannot tell
    st.status.value = { ...off } as never
    await nextTick()
    expect(ownSamples('test-model', true).value).toEqual([10])
  })
})

describe('ownNow', () => {
  const grid = { ...off, gridHz: 50 }
  const past = [{ start: 0, end: 7_200_000, minutes: 120, usedKWh: 0.1, ownKWh: 0.09, socFrom: 50, socTo: 40 }]

  test('on the battery what it spends now; on the grid what was learned with the sockets as they are, else the last outage', () => {
    expect(ownNow(off, 2048, 'own-a', false, past)).toBe(10)
    expect(ownNow(grid, 2048, 'own-a', true, past)).toBe(45) // 0,09 kWh over 2 h
    ownSamples('own-a', true).value = Array(10).fill(52)
    expect(ownNow(grid, 2048, 'own-a', true, past)).toBe(52)
    expect(ownNow(grid, 2048, 'own-a', false, past)).toBe(45) // nothing learned without the sockets
    expect(ownNow(grid, 2048, 'own-a', undefined, [])).toBeNull()
  })
})
