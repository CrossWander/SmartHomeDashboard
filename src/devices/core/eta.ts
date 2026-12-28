import type { Reading } from './types'

// The station's own "time left" (register 59) and "time to full" (58) jump by hours at a small load:
// 27 h and 50 h a few minutes apart at 15–19 W. Smoothed here over the last 3 minutes, before any page sees them.
const MIN = 60_000
const WINDOW = 3 * MIN

export type EtaSample = { t: number; left: number; full: number; out: number }

/** Adds a reading and keeps the last 3 minutes. */
export function addSample(buf: EtaSample[], s: Reading, now: number): EtaSample[] {
  return [...buf.filter((x) => now - x.t < WINDOW), { t: now, left: s.minutesLeft, full: s.minutesToFull, out: s.outTotal }]
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]

// The moment each reading says the battery will be empty (or full) stays put while the load does,
// so the median of those moments ignores a jumpy reading; a real change of load wins it after half the window.
function smooth(buf: EtaSample[], key: 'left' | 'full', now: number): number {
  const last = buf.at(-1)
  if (!last || last[key] <= 0) return last?.[key] ?? 0
  const ends = buf.filter((x) => x[key] > 0).map((x) => x.t + x[key] * MIN)
  return Math.max(1, Math.round((median(ends) - now) / MIN))
}

// The load behind `left`: the middle one of the same readings, the greatest first, as the greatest load ends the
// earliest. So a step of the load turns both in the same reading. undefined while there is no time left to go with.
const outBehind = (buf: EtaSample[]): number | undefined => {
  if (!buf.length || buf.at(-1)!.left <= 0) return undefined
  const outs = buf.filter((x) => x.left > 0).map((x) => x.out)
  return outs.sort((a, b) => b - a)[Math.floor(outs.length / 2)]
}

/** The time left and the time to full, in minutes from now, smoothed; out: the load, W, over the minutes of `left`. */
export const smoothed = (buf: EtaSample[], now: number) => ({ left: smooth(buf, 'left', now), full: smooth(buf, 'full', now), out: outBehind(buf) })
