import { afterEach, describe, expect, test, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { status } from '../fossibot/fixtures'
import { learned, ownSamples, sampleOf, watchOwnDraw } from './ownDraw'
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
  test('what the station spends itself, only with its sockets off and running from the battery', () => {
    expect(sampleOf(off, 2048, false)).toBe(10) // 80 % of 2048 Wh over 1640 min ≈ 60 W, 50 W of it out
    expect(sampleOf(off, 2048, true)).toBeNull()
    expect(sampleOf(off, 2048, undefined)).toBeNull() // a driver that cannot tell
    expect(sampleOf({ ...off, gridHz: 50 }, 2048, false)).toBeNull()
  })
})

describe('watchOwnDraw', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  test('a sample a minute at most, kept in the browser', async () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 8, 18, 0).getTime() })
    const mem = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v) })
    const st = { status: ref(null), state: ref('connected'), driver: { id: 'test-model', capacityWh: 2048, acOn: () => false } }
    effectScope(true).run(() => watchOwnDraw(st as unknown as Station))
    st.status.value = off as never
    await nextTick()
    st.status.value = { ...off } as never
    await nextTick()
    expect(ownSamples('test-model').value).toEqual([10])
    vi.advanceTimersByTime(61_000)
    st.status.value = { ...off } as never
    await nextTick()
    expect(ownSamples('test-model').value).toEqual([10, 10])
    expect(JSON.parse(mem.get('smd-own-no-sockets-test-model')!)).toEqual([10, 10])
  })
})
