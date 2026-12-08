import { describe, expect, test } from 'vitest'
import { batteryDraw, chargeEtaMin, storedKWh } from './energy'
import type { Point } from './history'

describe('storedKWh', () => {
  test('41 % of 2048 Wh is 0.84 kWh', () => {
    expect(storedKWh(41, 2048)).toBe(0.84)
    expect(storedKWh(100, 2048)).toBe(2.05)
    expect(storedKWh(0, 2048)).toBe(0)
  })
  test('the battery size is the station’s', () => {
    expect(storedKWh(50, 1024)).toBe(0.51)
  })
})

describe('chargeEtaMin', () => {
  test('41 → 100 % at 1100 W takes about 66 minutes', () => {
    expect(chargeEtaMin(41, 100, 1100, 2048)).toBe(66) // 0.59 × 2048 Wh ÷ 1100 W
  })
  test('null when there is no charge power or the limit is reached', () => {
    expect(chargeEtaMin(41, 100, 0, 2048)).toBeNull()
    expect(chargeEtaMin(80, 80, 1100, 2048)).toBeNull()
    expect(chargeEtaMin(90, 80, 1100, 2048)).toBeNull()
  })
})

describe('batteryDraw', () => {
  const MIN = 60_000
  const T0 = new Date(2026, 11, 8, 12, 0).getTime()
  // 30 minutes of discharge, 80 → 78 % (41 Wh of 2048), 59 W at the outputs; charging before it.
  const charging: Point[] = Array.from({ length: 10 }, (_, i) => ({ t: T0 - (20 - i) * MIN, soc: 79, inW: 500, outW: 59, grid: true }))
  const steady = (over: Partial<Point> = {}, at = 15): Point[] =>
    Array.from({ length: 31 }, (_, i) => ({ t: T0 + i * MIN, soc: Math.round((80 - (i * 2) / 30) * 10) / 10, inW: 0, outW: 59, grid: false, ...(i === at ? over : {}) }))
  const now = T0 + 31 * MIN + 20_000

  test('the battery gives what its charge lost; the rest past the outputs the station spends itself', () => {
    expect(batteryDraw([...charging, ...steady()], 2048, now)).toEqual({ fromBatteryW: 82, outW: 59, lossW: 23 })
  })
  test('nothing while something came in or the grid was there: the charge then does not tell the draw', () => {
    expect(batteryDraw(steady({ inW: 300 }), 2048, now)).toBeNull()
    expect(batteryDraw(steady({ grid: true }), 2048, now)).toBeNull()
  })
  test('nothing over a gap in the record, nor before 30 minutes are recorded', () => {
    expect(batteryDraw(steady().filter((p) => p.t < T0 + 10 * MIN || p.t > T0 + 14 * MIN), 2048, now)).toBeNull()
    expect(batteryDraw(steady().slice(12), 2048, now)).toBeNull()
  })
  test('nothing when the charge fell under 1 %: a 0.1 % step is 2 Wh, mostly rounding', () => {
    expect(batteryDraw(steady().map((p) => ({ ...p, soc: 80 - (p.t - T0) / MIN / 60 })), 2048, now)).toBeNull()
  })
  test('nothing on old numbers, nor when the battery lost less than went out', () => {
    expect(batteryDraw(steady(), 2048, now + 5 * MIN)).toBeNull()
    expect(batteryDraw(steady().map((p) => ({ ...p, outW: 120 })), 2048, now)).toBeNull()
  })
})
