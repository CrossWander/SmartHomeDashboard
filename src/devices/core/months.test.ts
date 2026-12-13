import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { Point } from './history'
import { dayTotals, loadDays, monthRows, recordDays } from './months'

let saved: Record<string, string>
beforeEach(() => {
  saved = {}
  vi.stubGlobal('localStorage', { getItem: (k: string) => saved[k] ?? null, setItem: (k: string, v: string) => (saved[k] = v) })
})
afterEach(() => vi.unstubAllGlobals())

const MIN = 60_000
const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime()
const run = (from: number, n: number, p: Partial<Point>): Point[] => Array.from({ length: n }, (_, i) => ({ t: from + i * MIN, soc: 50, inW: 0, outW: 0, ...p }))
// Dec 8: an hour charging from the grid, 100 W of it straight to the appliances; Dec 9: two hours without it at 300 W.
const week = [...run(at(8, 10), 60, { grid: true, inW: 600, outW: 100 }), ...run(at(9, 2), 120, { grid: false, outW: 300 })]
const H = (by: Record<number, number>) => Array.from({ length: 24 }, (_, h) => by[h] ?? 0)
const dec8 = { off: 0, out: 0.1, in: 0.6, grid: 0.6, hours: H({ 10: 0.6 }), rec: 60 }
const dec9 = { off: 120, out: 0.6, in: 0, grid: 0, hours: H({}), rec: 120 }

test('a day’s totals from its minutes: without the grid, given, taken, from the grid, recorded', () => {
  expect(dayTotals(week, at(9, 12))).toEqual({ '2026-12-08': dec8, '2026-12-09': dec9 })
})

test('kept for good: a day gone from the week stays; of two counts of a day the fuller one', () => {
  recordDays('A', week, at(9, 12))
  recordDays('A', [], at(16, 12)) // a week later the history has neither
  expect(loadDays('A')).toEqual({ '2026-12-08': dec8, '2026-12-09': dec9 })
  recordDays('A', run(at(8, 40), 30, { grid: true, inW: 600, outW: 100 }), at(9, 12)) // Dec 8 cut to its last half hour
  expect(loadDays('A')['2026-12-08']).toEqual(dec8)
  recordDays('B', week, at(9, 12))
  expect(Object.keys(loadDays('B')).sort()).toEqual(['2026-12-08', '2026-12-09']) // each station its own
})

test('by month, the newest first: the days summed, the grid at the tariff, the days recorded', () => {
  const days = { '2026-11-30': { off: 60, out: 1, in: 2, grid: 2, rec: 600 }, '2026-12-08': dec8, '2026-12-09': dec9 }
  expect(monthRows(days, 4.32, at(9, 12))).toEqual([
    { key: '2026-12', month: 'Грудень', days: 'записано 2 дні', off: '2 год', out: '0,70', in: '0,60', cost: '≈ 2,59 грн' },
    { key: '2026-11', month: 'Листопад', days: 'записано 1 день', off: '1 год', out: '1,00', in: '2,00', cost: '≈ 8,64 грн' },
  ])
  expect(monthRows(days, null, at(9, 12))[0].cost).toBe('—')
  expect(monthRows({ '2025-12-01': dec8 }, null, at(9, 12))[0].month).toBe('Грудень 2025') // another year says it
})

test('by month with zones: each hour at its price; days kept before the hours were, at the base tariff', () => {
  const days = { '2026-12-07': { off: 0, out: 0, in: 1, grid: 1, rec: 600 }, '2026-12-08': { ...dec8, hours: H({ 10: 0.2, 23: 0.4 }) } }
  expect(monthRows(days, 4.32, at(9, 12), [{ from: 23, to: 7, uah: '2,16' }])[0].cost).toBe('≈ 6,05 грн') // 1·4,32 + 0,2·4,32 + 0,4·2,16
})

test('a day’s grid kWh by the hour they were taken in', () => {
  expect(dayTotals(run(at(8, 23), 60, { grid: true, inW: 600 }), at(9, 12))['2026-12-08']).toMatchObject({ grid: 0.6, hours: H({ 23: 0.6 }) })
})

test('the day the clocks go back has 25 hours: all of them count, by the calendar', () => {
  const tz = process.env.TZ
  process.env.TZ = 'Europe/Kyiv'
  try {
    const from = new Date(2026, 9, 25).getTime()
    const n = (new Date(2026, 9, 26).getTime() - from) / MIN // 1500
    const d = dayTotals(run(from, n, { grid: true, inW: 1000 }), new Date(2026, 9, 26, 0, 30).getTime())['2026-10-25']
    expect(d.in).toBe(25)
    expect(d.grid).toBe(25)
    expect(d.hours![23]).toBe(1)
  } finally {
    process.env.TZ = tz
  }
})
