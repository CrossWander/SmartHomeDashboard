import type { Point } from './history'
import type { Reading } from './types'

/** kWh in the battery at soc %, two decimals. */
export const storedKWh = (soc: number, capacityWh: number) => Math.round((soc / 100) * capacityWh / 10) / 100

/** Minutes from soc to the charge limit at w watts of charge; null when it will not charge. */
export function chargeEtaMin(soc: number, chargeLimit: number, w: number, capacityWh: number): number | null {
  if (w <= 0 || soc >= chargeLimit) return null
  return Math.round((((chargeLimit - soc) / 100) * capacityWh * 60) / w)
}

const MIN = 60_000
const WINDOW = 30 * MIN
const GAP = 2 * MIN

export type BatteryDraw = { fromBatteryW: number; outW: number; lossW: number }

/**
 * What the battery really gives, from how fast its charge fell over the last 30 minutes, and what of it the station
 * spends itself (inverter, converters, screen): it reports only what leaves its outputs. at: the time of the reading.
 * null unless those 30 minutes are recorded without a gap, with nothing coming in and no grid, and the charge fell
 * at least 1 %: a 0.1 % step is 2 Wh, so a smaller drop is mostly rounding.
 */
export function batteryDraw(points: Point[], capacityWh: number, at: number): BatteryDraw | null {
  const last = points.at(-1)
  if (!last || at - last.t > 3 * MIN) return null
  let first = last
  let outSum = 0
  let n = 0
  for (let i = points.length - 1; i >= 0 && points[i].t >= last.t - WINDOW; i--) {
    const p = points[i]
    if (p.inW > 4 || p.grid || first.t - p.t > GAP) return null
    first = p
    outSum += p.outW
    n++
  }
  const drop = first.soc - last.soc
  if (last.t - first.t < WINDOW - GAP || drop < 1) return null
  const fromBatteryW = Math.round(((drop / 100) * capacityWh) / ((last.t - first.t) / (60 * MIN)))
  const outW = Math.round(outSum / n)
  return fromBatteryW < outW ? null : { fromBatteryW, outW, lossW: fromBatteryW - outW }
}

/**
 * The same at once, from the station's own «time left»: it counts by the battery's real current (live check of
 * 2026-12-08: 16 h 56 min at 80.5 % ≈ 97 W against ~98 W measured), down to 0 %. Follows a change of load in about
 * a minute and a half, as the forecast is smoothed (`eta.ts`). null with something coming in, the grid, or no forecast.
 * The station's own share is the forecast less the load of the same minutes; the load told is the one now.
 */
export function forecastDraw(s: Reading, capacityWh: number): BatteryDraw | null {
  if (s.minutesLeft <= 0 || s.inTotal > 4 || s.gridHz > 0) return null
  const lossW = Math.round(((s.soc / 100) * capacityWh * 60) / s.minutesLeft) - steadyOutW(s)
  return lossW < 0 ? null : { fromBatteryW: s.outTotal + lossW, outW: s.outTotal, lossW }
}

/** The load the time left was counted with, W: goes with minutesLeft and lossW, while outTotal jumps under them. */
export const steadyOutW = (s: Reading) => s.outSmoothed ?? s.outTotal
