import { expect, test } from 'vitest'
import { costCard, gridKWh, isNight, parseTariff, priced } from './cost'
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
  expect(g).toEqual({ today: 0.6, week: 0.9, intoBattery: 0.8, todayNight: 0, weekNight: 0 })
})

test('the card: what it cost today and over the week, and what of it the losses took', () => {
  const g = { today: 0.6, week: 0.9, intoBattery: 0.8, todayNight: 0, weekNight: 0 }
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

test('night is 23:00–07:00 by the clock here', () => {
  const at = (h: number, m = 0) => new Date(2026, 11, 9, h, m).getTime()
  expect([at(23), at(2), at(6, 59)].map(isNight)).toEqual([true, true, true])
  expect([at(7), at(12), at(22, 59)].map(isNight)).toEqual([false, false, false])
})

test('from the grid at night: the minutes between 23:00 and 07:00, today and over the week', () => {
  const g = gridKWh(
    [
      ...hour(new Date(2026, 11, 8, 23, 0).getTime(), { grid: true, inW: 300 }), // last night, before midnight
      ...hour(new Date(2026, 11, 9, 2, 0).getTime(), { grid: true, inW: 600 }), // tonight, past midnight
      ...hour(now - 3 * 60 * MIN, { grid: true, inW: 600 }), // the day
    ],
    now,
  )
  expect(g).toMatchObject({ today: 1.2, week: 1.5, todayNight: 0.6, weekNight: 0.9 })
})

test('priced by zone: the night kWh at the night tariff, all at the one tariff without it', () => {
  expect(priced(0.9, 0.6, 4.32, 2.16)).toBeCloseTo(0.3 * 4.32 + 0.6 * 2.16)
  expect(priced(0.9, 0.6, 4.32, null)).toBeCloseTo(0.9 * 4.32)
})

test('the card with a night tariff: each kWh at its zone, and what charging only at night would have saved', () => {
  const g = { today: 0.6, week: 0.9, intoBattery: 0.8, todayNight: 0.6, weekNight: 0.6 }
  const c = costCard(g, 4.32, 0.8, 2.16)
  expect(c.stats.map((s) => s.v)).toEqual(['≈ 2,59 грн', '≈ 1,30 грн', '≈ 0,46 грн']) // losses at the week's mean price
  expect(c.zones).toBe('За тиждень вночі 0,60 kWh з 0,90 · якби вся зарядка була вночі — дешевше на 0,65 грн')
  expect(costCard({ ...g, weekNight: 0.9 }, 4.32, 0.8, 2.16).zones).toBe('За тиждень вночі 0,90 kWh з 0,90')
  expect(costCard(g, 4.32, 0.8, null).zones).toBeNull()
  expect(costCard({ ...g, week: 0, weekNight: 0 }, 4.32, 0.8, 2.16).zones).toBeNull()
})
