import { expect, test } from 'vitest'
import { costCard, gridKWh, parseTariff } from './cost'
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
  expect(g).toEqual({ today: 0.6, week: 0.9, intoBattery: 0.8 })
})

test('the card: what it cost today and over the week, and what of it the losses took', () => {
  const g = { today: 0.6, week: 0.9, intoBattery: 0.8 }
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
