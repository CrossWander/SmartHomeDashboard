// «По місяцях» on «Енергія»: the history keeps a week, so each day's totals are kept on their own, for good — a small
// record a day per station. Counted from the minutes the site recorded, as the rest of the page.
import { watch } from 'vue'
import { isNight, priced } from './cost'
import { dailyEnergy, stamp, type Point } from './history'
import { formatDuration } from './runway'
import type { Station } from './station'

/**
 * off and rec: minutes without the grid and recorded; out, in, grid (taken from the grid) and night (of it, at night):
 * kWh. Days kept before night was counted have none.
 */
export type DayTotals = { off: number; out: number; in: number; grid: number; night?: number; rec: number }

const KEY = (id: string) => `smd-days:${id}`
const DAY = 86_400_000
const kwh = (wattMinutes: number) => Math.round(wattMinutes / 60 / 10) / 100

/** The totals of the days the history holds, by 'YYYY-MM-DD'; days with nothing recorded left out. */
export function dayTotals(points: Point[], nowMs: number): Record<string, DayTotals> {
  const out: Record<string, DayTotals> = {}
  for (const d of dailyEnergy(points, nowMs, 8)) {
    if (!d.recordedMin && !d.offMin) continue
    const grid = points.filter((p) => p.t >= d.day && p.t < d.day + DAY && p.grid === true)
    const sum = (ps: Point[]) => kwh(ps.reduce((a, p) => a + p.inW, 0))
    out[stamp(d.day).slice(0, 10)] = {
      off: d.offMin,
      out: d.outKWh,
      in: d.inKWh,
      grid: sum(grid),
      night: sum(grid.filter((p) => isNight(p.t))),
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

/** A row a month, the newest first; the cost of the grid at the tariffs now ('—' without one). */
export function monthRows(days: Record<string, DayTotals>, uah: number | null, nowMs: number, night: number | null = null): MonthRow[] {
  const months = new Map<string, Required<DayTotals> & { n: number }>()
  for (const [day, t] of Object.entries(days)) {
    const m = months.get(day.slice(0, 7)) ?? { off: 0, out: 0, in: 0, grid: 0, night: 0, rec: 0, n: 0 }
    months.set(day.slice(0, 7), {
      off: m.off + t.off,
      out: m.out + t.out,
      in: m.in + t.in,
      grid: m.grid + t.grid,
      night: m.night + (t.night ?? 0),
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
        cost: uah === null ? '—' : `≈ ${num(priced(m.grid, m.night, uah, night))} грн`,
      }
    })
}
