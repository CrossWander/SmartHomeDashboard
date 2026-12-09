import { expect, test } from 'vitest'
import { costCard, gridKWh, hourPrices, parseTariff, readZones, type Zone } from './cost'
import type { Point } from './history'

test('the tariff as typed: comma or point; anything else is none', () => {
  expect(parseTariff('4,32')).toBe(4.32)
  expect(parseTariff(' 4.32 ')).toBe(4.32)
  for (const bad of ['', 'abc', '0', '-1', '4,3,2']) expect(parseTariff(bad), bad).toBeNull()
})

const now = new Date(2026, 11, 9, 18, 0).getTime()
const MIN = 60_000
const hour = (from: number, p: Partial<Point>): Point[] =>
  Array.from({ length: 60 }, (_, i) => ({ t: from + i * MIN, soc: 50, inW: 0, outW: 0, ...p }))
/** kWh by hour of the day: the hours given, the rest 0. */
const H = (by: Record<number, number>) => Array.from({ length: 24 }, (_, h) => by[h] ?? 0)
const NIGHT: Zone = { from: 23, to: 7, uah: '2,16' }

test('from the grid: the minutes it was there, today and over the stored week; what went past the appliances is what went into the battery', () => {
  const g = gridKWh(
    [
      ...hour(now - 24 * 60 * MIN, { grid: true, inW: 300 }), // yesterday
      ...hour(now - 3 * 60 * MIN, { grid: true, inW: 600, outW: 100 }), // today, 100 W of it straight to the appliances
      ...hour(now - 2 * 60 * MIN, { grid: false, inW: 200 }), // no grid: the sun, not paid for
      ...hour(now - 60 * MIN, { inW: 500 }), // grid not told (old minutes): not counted
    ],
    now,
  )
  expect(g).toEqual({ today: 0.6, week: 0.9, intoBattery: 0.8, todayHours: H({ 15: 0.6 }), weekHours: H({ 15: 0.6, 18: 0.3 }) })
})

test('the card: what it cost today and over the week, and what of it the losses took', () => {
  const g = { today: 0.6, week: 0.9, intoBattery: 0.8, todayHours: H({ 15: 0.6 }), weekHours: H({ 15: 0.6, 18: 0.3 }) }
  expect(costCard(g, 4.32, 0.8).stats).toEqual([
    { k: 'За тиждень', v: '≈ 3,89 грн', n: '0,90 kWh з мережі' },
    { k: 'Сьогодні', v: '≈ 2,59 грн', n: '0,60 kWh з мережі' },
    { k: 'На втрати', v: '≈ 0,69 грн', n: 'за тиждень: зарядка, інвертор і сама станція' },
  ])
  expect(costCard(g, 4.32, null).stats[2]).toEqual({ k: 'На втрати', v: '—', n: 'з’явиться, коли сайт порахує «Втрати за тиждень»' })
  const none = costCard(g, null, 0.8)
  expect(none.stats.map((s) => s.v)).toEqual(['—', '—', '—'])
  expect(none.note).toMatch(/^Вкажіть тариф/)
})

test('the price of each hour: the first zone with a price that takes it, the rest at the base tariff', () => {
  const p = hourPrices(4.32, [NIGHT, { from: 8, to: 11, uah: '6.48' }, { from: 9, to: 10, uah: '1' }, { from: 12, to: 14, uah: '' }, { from: 5, to: 5, uah: '1' }])
  expect(p).toEqual([
    2.16, 2.16, 2.16, 2.16, 2.16, 2.16, 2.16, // 00–06: the night, over midnight
    4.32, 6.48, 6.48, 6.48, // 08–10: the peak; 09 is in an overlapping zone too, the first one wins
    4.32, 4.32, 4.32, 4.32, 4.32, 4.32, 4.32, 4.32, 4.32, 4.32, 4.32, 4.32, // a zone with no price, or none long, counts for nothing
    2.16,
  ])
})

test('from the grid by hour of the day: the hour each minute was taken in, today and over the week', () => {
  const g = gridKWh(
    [
      ...hour(new Date(2026, 11, 8, 23, 0).getTime(), { grid: true, inW: 300 }), // last night, before midnight
      ...hour(new Date(2026, 11, 9, 2, 0).getTime(), { grid: true, inW: 600 }), // tonight, past midnight
      ...hour(now - 3 * 60 * MIN, { grid: true, inW: 600 }), // the day
    ],
    now,
  )
  expect(g).toMatchObject({ today: 1.2, week: 1.5, todayHours: H({ 2: 0.6, 15: 0.6 }), weekHours: H({ 2: 0.6, 15: 0.6, 23: 0.3 }) })
})

test('the card with zones: each hour at its price, the kWh of each zone, and what charging only in the cheapest would have saved', () => {
  const g = { today: 0.6, week: 0.9, intoBattery: 0.8, todayHours: H({ 2: 0.6 }), weekHours: H({ 2: 0.6, 15: 0.3 }) }
  const c = costCard(g, 4.32, 0.8, [NIGHT])
  expect(c.stats.map((s) => s.v)).toEqual(['≈ 2,59 грн', '≈ 1,30 грн', '≈ 0,46 грн']) // losses at the week's mean price
  expect(c.zones).toEqual(['За тиждень: 23:00–07:00 — 0,60 kWh · решта — 0,30 kWh', 'Якби вся зарядка була з 23:00 до 07:00 — дешевше на 0,65 грн'])
  // all of it in the cheapest already: nothing to save
  expect(costCard({ ...g, weekHours: H({ 2: 0.9 }) }, 4.32, 0.8, [NIGHT]).zones).toEqual(['За тиждень: 23:00–07:00 — 0,90 kWh · решта — 0,00 kWh'])
  // only a dearer zone: the cheapest is outside the zones
  expect(costCard({ ...g, weekHours: H({ 9: 0.3, 15: 0.6 }) }, 4.32, 0.8, [{ from: 8, to: 11, uah: '6,48' }]).zones).toEqual([
    'За тиждень: 08:00–11:00 — 0,30 kWh · решта — 0,60 kWh',
    'Якби вся зарядка була поза зонами — дешевше на 0,65 грн',
  ])
  expect(costCard(g, 4.32, 0.8, []).zones).toEqual([])
  expect(costCard(g, 4.32, 0.8, [{ ...NIGHT, uah: '' }]).zones).toEqual([]) // a zone with no price yet
  expect(costCard(g, null, 0.8, [NIGHT]).zones).toEqual([])
  expect(costCard({ ...g, week: 0, weekHours: H({}) }, 4.32, 0.8, [NIGHT]).zones).toEqual([])
})

test('the zones as stored; the night tariff typed before zones becomes the 23:00–07:00 zone', () => {
  const from = (kv: Record<string, string>) => readZones((k) => kv[k] ?? null)
  expect(from({ 'smd-tariff-zones': JSON.stringify([NIGHT]) })).toEqual([NIGHT])
  expect(from({ 'smd-tariff-night': '2,16' })).toEqual([NIGHT])
  expect(from({ 'smd-tariff-night': '' })).toEqual([])
  expect(from({ 'smd-tariff-zones': 'broken' })).toEqual([])
  expect(from({ 'smd-tariff-zones': JSON.stringify([NIGHT, { from: 25, to: 7, uah: '1' }, { from: 1, to: 2 }]) })).toEqual([NIGHT])
})
