import { describe, expect, test } from 'vitest'
import { stationEvents } from './events'
import type { Point } from './history'

const M = 60_000
const at = (h: number, m: number) => new Date(2026, 10, 30, h, m).getTime()
/** One point a minute from `from` with the given charges; grid on unless said otherwise. */
const pts = (socs: number[], from = at(12, 0), grid: boolean | undefined = true): Point[] =>
  socs.map((soc, i) => ({ t: from + i * M, soc, inW: 0, outW: 300, grid }))
const flat = (n: number, from: number, grid: boolean, soc = 80) => pts(Array(n).fill(soc), from, grid)
const list = (p: Point[], now: number, o?: { dischargeLimit?: number; chargeLimit?: number }) =>
  stationEvents(p, now, o).map((e) => [e.t, e.text])

describe('stationEvents', () => {
  test('grid lost and back, newest first', () => {
    const p = [...flat(10, at(10, 0), true), ...flat(30, at(10, 10), false), ...flat(5, at(10, 40), true)]
    expect(list(p, at(11, 0))).toEqual([
      [at(10, 40), 'Світло повернулося · не було 30 хв'],
      [at(10, 10), 'Зникла мережа, живлення від батареї'],
    ])
  })

  test('each event has a tone', () => {
    // Full on the grid, an outage down to the discharge limit, two hours of nothing, the grid back.
    const p = [...pts([98, 99, 100], at(10, 0)), ...pts([60, 49, 30, 19, 10], at(10, 3), false), ...pts([12, 12], at(12, 10), false), ...pts([13], at(12, 12))]
    const tones = Object.fromEntries(stationEvents(p, at(12, 13), { dischargeLimit: 10, chargeLimit: 100 }).map((e) => [e.text.replace(/ \d.*| ·.*/, ''), e.tone]))
    expect(tones).toEqual({ 'Заряджено до': 'full', 'Зникла мережа, живлення від батареї': 'off', 'Заряд нижче': 'low', 'Заряд дійшов до порогу розряду': 'empty', 'Немає даних': 'gap', 'Світло повернулося': 'on' })
  })

  test('an outage already going on when the history starts has no "grid lost" event', () => {
    const p = [...flat(20, at(10, 0), false), ...flat(3, at(10, 20), true)]
    expect(list(p, at(11, 0))).toEqual([[at(10, 20), 'Світло повернулося · не було 20 хв']])
  })

  test('grid lost or back inside a gap in the data is not given a time it does not have', () => {
    // Outage seen 22:00–22:59, then the site was closed; at 08:00 the grid is back.
    const a = [...flat(60, at(21, 0), true), ...flat(60, at(22, 0), false), ...flat(5, at(8, 0) + 24 * 3600_000, true)]
    expect(list(a, at(9, 0) + 24 * 3600_000).map(([, text]) => text)).toEqual([
      'Немає даних 9 год: станція була вимкнена або без навантаження',
      'Зникла мережа, живлення від батареї',
    ])
    // Grid on until 21:30, site closed, reopened at 07:00 in an outage.
    const c = [...flat(30, at(21, 0), true), ...flat(30, at(7, 0) + 24 * 3600_000, false)]
    expect(list(c, at(7, 40) + 24 * 3600_000).map(([, text]) => text)).toEqual([
      'Немає даних 9 год 30 хв: станція була вимкнена або без навантаження',
    ])
  })

  test('an outage whose data simply stopped has not ended', () => {
    const p = [...flat(10, at(10, 0), true), ...flat(30, at(10, 10), false)]
    expect(list(p, at(10, 50)).map(([, text]) => text)).toEqual(['Зникла мережа, живлення від батареї'])
  })

  test('events of the same minute keep their real order, newest first', () => {
    expect(list(pts([55, 18]), at(13, 0))).toEqual([
      [at(12, 1), 'Заряд нижче 20 %'],
      [at(12, 1), 'Заряд нижче 50 %'],
    ])
  })

  test('no discharge-limit event until the settings say where the limit is', () => {
    expect(list(pts([22, 21, 19.5, 9.9]), at(13, 0))).toEqual([[at(12, 2), 'Заряд нижче 20 %']])
  })

  test('charge crossing 50 % and 20 % is told once each, despite wobble around the line', () => {
    expect(list(pts([52, 51, 49.9, 50.5, 49.8, 45, 30, 20.5, 19, 21, 19.5]), at(13, 0))).toEqual([
      [at(12, 8), 'Заряд нижче 20 %'],
      [at(12, 2), 'Заряд нижче 50 %'],
    ])
  })

  test('a threshold counts again once the charge has risen well above it', () => {
    expect(list(pts([55, 49, 60, 48]), at(13, 0))).toEqual([
      [at(12, 3), 'Заряд нижче 50 %'],
      [at(12, 1), 'Заряд нижче 50 %'],
    ])
  })

  test('the discharge limit from the settings is its own event', () => {
    expect(list(pts([22, 21, 19.5, 15, 10.5, 9.9]), at(13, 0), { dischargeLimit: 10 })).toEqual([
      [at(12, 5), 'Заряд дійшов до порогу розряду 10 %'],
      [at(12, 2), 'Заряд нижче 20 %'],
    ])
  })

  test('charged to the charge limit, once until the charge drops back', () => {
    expect(list(pts([97, 98.5, 99.4, 100, 100, 98, 100]), at(13, 0))).toEqual([[at(12, 3), 'Заряджено до 100 %']])
    expect(list(pts([78, 79.5, 80]), at(13, 0), { chargeLimit: 80 })).toEqual([[at(12, 2), 'Заряджено до 80 %']])
  })

  test('a gap says what the station did meanwhile, told by its charge, as the charts do', () => {
    expect(list([...pts([80], at(9, 0)), ...pts([70], at(11, 0))], at(12, 0))).toEqual([[at(9, 1), 'Немає даних 1 год 59 хв: сайт не записував — станція живила дім']])
    expect(list([...pts([40], at(9, 0)), ...pts([45], at(11, 0))], at(12, 0))).toEqual([[at(9, 1), 'Немає даних 1 год 59 хв: сайт не записував — станція заряджалась']])
  })

  test('a threshold crossed while there was no data is not given the time the data came back', () => {
    const p = [...flat(5, at(10, 0), false, 60), ...flat(5, at(18, 0), false, 15)]
    const texts = list(p, at(18, 10)).filter(([, text]) => /Заряд нижче/.test(text as string))
    expect(texts).toEqual([
      [at(18, 0), 'Заряд нижче 20 % (за час без даних)'],
      [at(18, 0), 'Заряд нижче 50 % (за час без даних)'],
    ])
  })
  test('a long gap in the data is an event; a short one is not', () => {
    const p = [...pts([60, 60, 60], at(9, 0)), ...pts([60, 60], at(9, 5)), ...pts([60], at(10, 0))]
    expect(list(p, at(11, 0))).toEqual([[at(9, 7), 'Немає даних 53 хв: станція була вимкнена або без навантаження']])
  })
})
