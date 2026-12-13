// «По місяцях» on «Енергія»: the history keeps a week, so each day's totals are kept on their own, for good — a small
// record a day per station. Counted from the minutes the site recorded, as the rest of the page.
import { watch } from 'vue'
import { costOf, hourKWh, hourPrices, type Zone } from './cost'
import { dailyEnergy, stamp, type Point } from './history'
import { formatDuration } from './runway'
import type { Station } from './station'

/**
 * off and rec: minutes without the grid and recorded; out, in and grid (taken from the grid): kWh; hours: the grid kWh by
 * hour of the day, for the tariff zones (days kept before 2026-12-09 have none).
 */
export type DayTotals = { off: number; out: number; in: number; grid: number; hours?: number[]; rec: number }

const KEY = (id: string) => `smd-days:${id}`
const kwh = (wattMinutes: number) => Math.round(wattMinutes / 60 / 10) / 100

/** The totals of the days the history holds, by 'YYYY-MM-DD'; days with nothing recorded left out. */
export function dayTotals(points: Point[], nowMs: number): Record<string, DayTotals> {
  const out: Record<string, DayTotals> = {}
  for (const d of dailyEnergy(points, nowMs, 8)) {
    if (!d.recordedMin && !d.offMin) continue
    const next = new Date(d.day)
    next.setDate(next.getDate() + 1) // by the calendar, as dailyEnergy: the days the clocks change have 23 or 25 hours
    const grid = points.filter((p) => p.t >= d.day && p.t < next.getTime() && p.grid === true)
    out[stamp(d.day).slice(0, 10)] = {
      off: d.offMin,
      out: d.outKWh,
      in: d.inKWh,
      grid: kwh(grid.reduce((a, p) => a + p.inW, 0)),
      hours: hourKWh(grid),
      rec: d.recordedMin,
    }
  }
  return out
}

export function loadDays(id: string): Record<string, DayTotals> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY(id)) ?? 'null')
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {}
  } catch {
    return {}
  }
}

/**
 * The days of the history over the stored ones. Of two counts of a day the one with more minutes recorded: the week's
 * oldest day is cut by the history, its stored count is fuller.
 */
export function recordDays(id: string, points: Point[], nowMs: number) {
  const stored = loadDays(id)
  let changed = false
  for (const [day, t] of Object.entries(dayTotals(points, nowMs))) {
    const s = stored[day]
    if (s && (s.rec > t.rec || JSON.stringify(s) === JSON.stringify(t))) continue
    stored[day] = t
    changed = true
  }
  if (!changed) return
  try {
    localStorage.setItem(KEY(id), JSON.stringify(stored))
  } catch {
    // Storage off or full: not kept, but recording the station must not fail over it.
  }
}

/** Keeps the days of a station as its history grows. */
export const watchDays = (st: Station) =>
  watch(st.history, (h) => {
    if (st.id.value) recordDays(st.id.value, h, Date.now())
  })

export function dropDays(id: string) {
  try {
    localStorage.removeItem(KEY(id))
  } catch {
    // nothing kept anyway
  }
}

const MONTH = new Intl.DateTimeFormat('uk-UA', { month: 'long' })
const num = (v: number) => v.toFixed(2).replace('.', ',')
const daysWord = (n: number) => (n % 10 === 1 && n % 100 !== 11 ? 'день' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'дні' : 'днів')

export type MonthRow = { key: string; month: string; days: string; off: string; out: string; in: string; cost: string }

/**
 * A row a month, the newest first; the cost of the grid at the tariff and zones now ('—' without a tariff). Days kept
 * without their hours (flat) count at the base tariff.
 */
export function monthRows(days: Record<string, DayTotals>, base: number | null, nowMs: number, zs: Zone[] = []): MonthRow[] {
  type Month = Omit<DayTotals, 'hours'> & { hours: number[]; flat: number; n: number }
  const months = new Map<string, Month>()
  for (const [day, t] of Object.entries(days)) {
    const m = months.get(day.slice(0, 7)) ?? { off: 0, out: 0, in: 0, grid: 0, hours: Array<number>(24).fill(0), flat: 0, rec: 0, n: 0 }
    months.set(day.slice(0, 7), {
      off: m.off + t.off,
      out: m.out + t.out,
      in: m.in + t.in,
      grid: m.grid + t.grid,
      hours: t.hours ? m.hours.map((k, h) => k + (t.hours![h] ?? 0)) : m.hours,
      flat: m.flat + (t.hours ? 0 : t.grid),
      rec: m.rec + t.rec,
      n: m.n + 1,
    })
  }
  return [...months.entries()]
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .map(([key, m]) => {
      const [y, mo] = key.split('-').map(Number)
      const name = MONTH.format(new Date(y, mo - 1, 1))
      return {
        key,
        month: `${name[0].toUpperCase()}${name.slice(1)}${y === new Date(nowMs).getFullYear() ? '' : ` ${y}`}`,
        days: `записано ${m.n} ${daysWord(m.n)}`,
        off: formatDuration(m.off),
        out: num(m.out),
        in: num(m.in),
        cost: base === null ? '—' : `≈ ${num(costOf(m.hours, hourPrices(base, zs)) + m.flat * base)} грн`,
      }
    })
}
