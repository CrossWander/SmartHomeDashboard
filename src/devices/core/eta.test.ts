import { describe, expect, test } from 'vitest'
import { addSample, smoothed, type EtaSample } from './eta'
import { status } from '../fossibot/fixtures'

const now = new Date(2026, 11, 1, 20, 0).getTime()
const STEP = 3000 // the station is read every 3 s
// Readings ending at `now`, oldest first; left/full: the station's minutes for each.
function readings(lefts: number[], fulls?: number[]): EtaSample[] {
  let b: EtaSample[] = []
  lefts.forEach((left, i) => {
    b = addSample(b, status({ minutesLeft: left, minutesToFull: fulls?.[i] ?? 0 }), now - (lefts.length - 1 - i) * STEP)
  })
  return b
}

describe('smoothed time left', () => {
  test('a jumpy reading among steady ones does not move it (27 h against 50 h at 19 W)', () => {
    const lefts = Array.from({ length: 60 }, (_, i) => (i % 5 === 4 ? 1620 : 3000))
    lefts[59] = 1620 // the latest one is the odd one out
    const left = smoothed(readings(lefts), now).left
    expect(left).toBeGreaterThanOrEqual(2998)
    expect(left).toBeLessThanOrEqual(3000)
  })

  test('a real change of load shows within the window', () => {
    const lefts = [...Array(60).fill(3000), ...Array(40).fill(600)] // 2 min of the new load
    expect(smoothed(readings(lefts), now).left).toBe(600)
  })

  test('not discharging now: 0, whatever came before', () => {
    expect(smoothed(readings([3000, 3000, 0]), now).left).toBe(0)
  })

  test('the time to full is smoothed the same way', () => {
    const fulls = Array.from({ length: 30 }, (_, i) => (i === 29 ? 5 : 26))
    const full = smoothed(readings(Array(30).fill(0), fulls), now).full
    expect(full).toBeGreaterThanOrEqual(25) // "26 min" said 40 s ago is 25 min now, not the jumpy 5
    expect(full).toBeLessThanOrEqual(26)
  })

  test('only the last 3 minutes are kept', () => {
    const b = readings(Array(100).fill(3000))
    expect(b.length).toBe(60)
    expect(now - b[0].t).toBeLessThan(3 * 60_000)
  })
})
