import { describe, expect, test } from 'vitest'
import type { Point } from './history'
import { lossCard, losses, overall } from './losses'

const CAP = 2048
const MIN = 60_000
const t0 = new Date(2026, 11, 8, 8, 0).getTime()
/** n minutes recorded back to back from minute `from`. */
const minutes = (from: number, n: number, f: (i: number) => Partial<Point>): Point[] =>
  Array.from({ length: n }, (_, i) => ({ t: t0 + (from + i) * MIN, soc: 50, inW: 0, outW: 0, ...f(i) }))

// Charging 60 min: 480 W past the appliances (8 Wh a minute), 90 % of it kept by the battery; then full for 10 min,
// the station only keeping itself on the grid.
const rise = ((0.9 * 8) / CAP) * 100
const charging = minutes(0, 60, (i) => ({ soc: 40 + i * rise, inW: 520, outW: 40, grid: true }))
const full = minutes(60, 10, () => ({ soc: 40 + 59 * rise, inW: 100, outW: 40, grid: true }))
// On battery 120 min: 360 W to the appliances (6 Wh a minute), 70 % of what the battery gave.
const fall = (6 / 0.7 / CAP) * 100
const outage = minutes(100, 120, (i) => ({ soc: 90 - i * fall, outW: 360, grid: false }))

describe('losses', () => {
  test('charging: past the appliances against what the battery gained, cut where it got full; on battery: what it gave against what went out', () => {
    const l = losses([...charging, ...full, ...outage], CAP)
    expect(l.charge.inWh).toBeCloseTo(472) // 59 minutes between the first and the last
    expect(l.charge.outWh).toBeCloseTo(424.8)
    expect(l.charge).toMatchObject({ minutes: 59, seen: 70 })
    expect(l.discharge.inWh).toBeCloseTo(1020)
    expect(l.discharge.outWh).toBeCloseTo(714)
    expect(l.discharge).toMatchObject({ minutes: 119, seen: 120 })
  })

  test('only stretches seen whole: a gap splits one, under 1 % of charge is not told, nor a gain past what went in', () => {
    const split = losses([...charging.slice(0, 30), ...charging.slice(40)], CAP).charge // 10 minutes not recorded
    expect(split.inWh).toBeCloseTo(48 * 8) // 29 + 19 minutes
    expect(split.minutes).toBe(48)
    expect(losses(charging.slice(0, 3), CAP).charge).toEqual({ inWh: 0, outWh: 0, minutes: 0, seen: 3 })
    const jump = charging.map((p, i) => (i === 59 ? { ...p, soc: p.soc + 10 } : p)) // the station's estimate jumped
    expect(losses(jump, CAP).charge.inWh).toBe(0)
  })

  test('the sun charging it on battery ends the stretch; points saved before the grid was recorded count to neither', () => {
    const sun = outage.map((p, i) => (i >= 60 ? { ...p, inW: 100 } : p))
    expect(losses(sun, CAP).discharge.minutes).toBe(59)
    const old = [...charging, ...outage].map(({ grid: _, ...p }) => p)
    expect(losses(old, CAP)).toEqual({ charge: { inWh: 0, outWh: 0, minutes: 0, seen: 0 }, discharge: { inWh: 0, outWh: 0, minutes: 0, seen: 0 } })
  })
})

describe('lossCard', () => {
  test('both sides told: each, and what reaches the appliances of what came from the grid', () => {
    expect(lossCard(losses([...charging, ...full, ...outage], CAP))).toEqual({
      stats: [
        { k: 'Зарядка', v: '90 %', n: 'з мережі 0,47 kWh → у батарею 0,42 kWh' },
        { k: 'Розряд', v: '70 %', n: 'з батареї 1,02 kWh → приладам 0,71 kWh' },
        { k: 'З мережі до приладів', v: '≈63 %', n: 'з кожного 1 kWh доходить ~0,63 kWh' },
      ],
      note: 'За 7 днів, лише відрізки, які сайт бачив від початку до кінця: зарядка — 59 хв, розряд — 1 год 59 хв. Чим менше навантаження, тим більша частка йде на саму станцію.',
    })
  })

  test('too little seen of a side: a dash, how much was seen, and when it is counted', () => {
    expect(lossCard(losses([...charging.slice(0, 3), ...outage], CAP))).toEqual({
      stats: [
        { k: 'Зарядка', v: '—', n: 'мало даних: сайт бачив зарядку лише 3 хв' },
        { k: 'Розряд', v: '70 %', n: 'з батареї 1,02 kWh → приладам 0,71 kWh' },
        { k: 'З мережі до приладів', v: '—', n: 'з’явиться, коли сайт побачить зарядку від початку до кінця' },
      ],
      note: 'За 7 днів, лише відрізки, які сайт бачив від початку до кінця: розряд — 1 год 59 хв. Зарядка рахується, коли сайт відкритий і станція підключена, поки вона заряджається.',
    })
    const none = lossCard(losses([], CAP))
    expect(none.stats.map((s) => s.n)).toEqual([
      'мало даних: сайт ще не бачив зарядки',
      'мало даних: сайт ще не бачив відключення',
      'з’явиться, коли сайт побачить зарядку й відключення від початку до кінця',
    ])
    expect(none.note).toBe(
      'За 7 днів, лише відрізки, які сайт бачив від початку до кінця. Зарядка рахується, коли сайт відкритий і станція підключена, поки вона заряджається. Розряд — коли сайт відкритий під час відключення.',
    )
  })
})

test('overall: what of a grid kWh reaches the appliances through the battery, once both sides are told', () => {
  const side = (inWh: number, outWh: number) => ({ inWh, outWh, minutes: 60, seen: 60 })
  expect(overall({ charge: side(1000, 900), discharge: side(1000, 800) })).toBeCloseTo(0.72)
  expect(overall({ charge: side(100, 90), discharge: side(1000, 800) })).toBeNull() // under 200 Wh: not told
})
