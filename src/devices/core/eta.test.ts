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
    expect(smoothed(readings([3000, 3000, 0]), now).out).toBeUndefined()
  })

  test('the time to full is smoothed the same way', () => {
    const fulls = Array.from({ length: 30 }, (_, i) => (i === 29 ? 5 : 26))
    const full = smoothed(readings(Array(30).fill(0), fulls), now).full
    expect(full).toBeGreaterThanOrEqual(25) // "26 min" said 40 s ago is 25 min now, not the jumpy 5
    expect(full).toBeLessThanOrEqual(26)
  })

  test('what goes out is taken over the same minutes as the time left: a jump of the load moves neither', () => {
    let b: EtaSample[] = []
    for (let i = 0; i < 60; i++) b = addSample(b, status({ minutesLeft: 1755, outTotal: i === 59 ? 50 : 63 }), now - (59 - i) * STEP)
    expect(smoothed(b, now).out).toBe(63)
  })

  test('a step of the load moves the time left and the load in the same reading, up and down', () => {
    // 2048 Wh, 7 W the station's own: what the time left says less the load is 7 W in every reading.
    for (const [from, to] of [[50, 90], [90, 50]]) {
      let b: EtaSample[] = []
      for (let i = 0; i < 120; i++) {
        const out = i < 60 ? from : to
        const t = now + i * STEP
        b = addSample(b, status({ minutesLeft: Math.round((2048 * 60) / (out + 7)), outTotal: out }), t)
        const e = smoothed(b, t)
        expect(Math.abs((2048 * 60) / e.left - e.out! - 7), `${from} → ${to}, ${i}`).toBeLessThan(1)
      }
    }
  })

  test('only the last 3 minutes are kept', () => {
    const b = readings(Array(100).fill(3000))
    expect(b.length).toBe(60)
    expect(now - b[0].t).toBeLessThan(3 * 60_000)
  })
})
