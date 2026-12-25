import { describe, expect, test } from 'vitest'
import { houseForecast, type DayView, type Forecast, type Need } from '../devices/core/hourly'
import { clock } from '../devices/core/runway'
import { chargeWhy, compactStatus, dayPos, hourCells, lightRuns, nextNeed, scheduleProblem, seenNote } from './scheduleCompact'

const at = (h: number, m = 0, plus = 0) => new Date(2026, 11, 24 + plus, h, m).getTime()
const day = (outages: [number, number][], plus = 0): DayView => ({
  label: plus ? 'Завтра' : 'Сьогодні',
  start: at(0, 0, plus),
  hours: Array.from({ length: 24 }, (_, h) => ({ t: at(h, 0, plus), light: !outages.some(([a, b]) => h >= a && h < b), soc: 50, empty: false })),
  outages: outages.map(([a, b]) => ({ from: at(a, 0, plus), to: at(b, 0, plus), title: '' })),
})
const need = (when: string, needs: number, will: number, ok: boolean, tip: string): Need => ({ from: 0, to: 0, when, need: needs, will, ok, tip })
const f = (o: Partial<Forecast>): Forecast => ({ days: [], lead: '', verdict: null, socNext: null, charge: 'ok', socNow: null, seenAt: null, chain: [], chargeBy: null, needs: [], ...o })
const lasts = (ok: boolean) => ({ ok, head: '', text: '' })
/** A day of the schedule: its half hours, without light in the hours named. */
const off = (...hours: [number, number][]) => Array.from({ length: 48 }, (_, i) => !hours.some(([a, b]) => i / 2 >= a && i / 2 < b))

test('an hour cut by an outage is half light', () => {
  const [d] = houseForecast({ '2026-12-24': off([13.5, 17.5]) }, at(15, 19), false, []).days
  const c = hourCells(d, at(15, 19))
  expect([c[12].light, c[13].light, c[16].light, c[17].light]).toEqual([[true, true], [true, false], [false, false], [false, true]])
  expect(c[13].title).toBe('13:00 — світло є до 13:30, немає даних про заряд')
  expect(c[17].title).toBe('17:00 — без світла до 17:30, заряд не рахую')
  expect(c[17].label).toBe('—')
})
test('an hour says its charge: as recorded, or ≈ ahead', () => {
  const c = hourCells({ ...day([]), hours: day([]).hours.map((h) => ({ ...h, soc: 48, empty: h.t > at(20) })) }, at(15, 19))
  expect([c[15].label, c[15].fore, c[16].label, c[16].fore]).toEqual(['48', false, '≈48', true])
  expect(c[21].title).toBe('21:00 — світло є, ≈ 48 %, станція розряджена')
})

const runsOf = (days: Record<string, boolean[]>) => lightRuns(houseForecast(days, at(15, 19), false, []).days).map((r) => [clock(new Date(r.from)), clock(new Date(r.to)), r.light, r.open])
test('runs of light and outages, one over midnight; the end of what is published is open', () => {
  expect(runsOf({ '2026-12-24': off([13.5, 17], [22, 24]), '2026-12-25': off([0, 2]) })).toEqual([
    ['00:00', '13:30', true, false], ['13:30', '17:00', false, false], ['17:00', '22:00', true, false], ['22:00', '02:00', false, false], ['02:00', '00:00', true, true],
  ])
  expect(runsOf({ '2026-12-24': off([0, 24]) })).toEqual([['00:00', '00:00', false, true]])
  expect(runsOf({})).toEqual([])
})

describe('compactStatus', () => {
  test('in an outage: without light until it ends, the charge now to the charge then', () => {
    const s = compactStatus(f({ days: [day([[13, 17]])], socNow: 41, socNext: 21, verdict: lasts(true), needs: [need('зараз — до 17:00', 31, 41, true, '')] }), at(15, 19))
    expect(s).toEqual({ title: 'Без світла до 17:00', pill: { text: '41 % → ≈ 21 % ✓', ok: true }, warn: null })
  })
  test('with light: until the next outage, and the charge there will be by it', () => {
    const s = compactStatus(f({ days: [day([[13, 17]])], socNow: 62, socNext: 76, verdict: lasts(true) }), at(9))
    expect([s.title, s.pill?.text]).toEqual(['Світло є до 13:00', '62 % → ≈ 76 % ✓'])
  })
  test('with light and the next outage tomorrow: light until tomorrow’s time', () =>
    expect(compactStatus(f({ days: [day([[13, 17]]), day([[0, 2]], 1)] }), at(18, 12)).title).toBe('Світло є до завтра 00:00'))
  test('an outage over midnight ends tomorrow; with tomorrow not published nobody knows when', () => {
    expect(compactStatus(f({ days: [day([[22, 24]]), day([[0, 2]], 1)] }), at(23)).title).toBe('Без світла до завтра 02:00')
    expect(compactStatus(f({ days: [day([[22, 24]])] }), at(23)).title).toBe('Без світла')
  })
  test('no outage ahead: just that there is light', () => expect(compactStatus(f({ days: [day([])] }), at(9)).title).toBe('Світло є'))
  test('no station on line sees the grid: what the title says is the schedule’s', () => {
    expect(compactStatus(f({ days: [day([[13, 17]])], charge: 'offline' }), at(15)).title).toBe('За графіком без світла до 17:00')
    expect(compactStatus(f({ days: [day([[13, 17]])], seenAt: at(8) }), at(9)).title).toBe('За графіком світло є до 13:00')
  })
  test('the warning is the first outage the charge will not last, said as the card says it', () => {
    const tomorrow = need('завтра 00:00–02:00', 65, 20, false, 'зарядіть до 65 % до 00:00')
    expect(compactStatus(f({ days: [day([])], needs: [need('зараз — до 17:00', 31, 41, true, ''), tomorrow] }), at(15, 19)).warn).toBe('Завтра 00:00–02:00 — зарядіть до 65 % до 00:00')
    const now = need('зараз — до 17:00', 50, 41, false, 'тримайте навантаження до 360 W')
    expect(compactStatus(f({ days: [day([])], needs: [now, tomorrow] }), at(15, 19)).warn).toBe('Зараз до 17:00 — тримайте навантаження до 360 W')
  })
  test('the charge not counted: no badge', () => expect(compactStatus(f({ days: [day([[13, 17]])], charge: 'unknown', socNow: 41 }), at(15, 19)).pill).toBeNull())
})

test('the next outage: the one after the one going on', () => {
  const [now, next] = [need('зараз — до 17:00', 31, 41, true, ''), need('завтра 00:00–02:00', 65, 20, false, '')]
  expect(nextNeed(f({ needs: [now, next] }))).toBe(next)
  expect(nextNeed(f({ needs: [next] }))).toBe(next)
  expect(nextNeed(f({ needs: [now] }))).toBeNull()
})

test('a charge that is not of now says when it was seen, and whose it is when there are several', () => {
  expect(seenNote([{ name: 'A' }], at(15, 19))).toBe('')
  expect(seenNote([{ name: 'A', seenAt: at(16, 29, -1) }], at(15, 19))).toBe('Заряд — яким сайт бачив станцію вчора о 16:29.')
  expect(seenNote([{ name: 'A' }, { name: 'B', seenAt: at(8) }], at(15, 19))).toBe('Заряд — яким його бачив сайт: «B» сьогодні о 08:00.')
})

test('a moment’s place in its day, by the clock', () => {
  expect([at(0), at(6), at(15, 30), at(3, 0, 1)].map((t) => dayPos(t, at(0)))).toEqual([0, 25, (15.5 / 24) * 100, 100])
  expect(dayPos(at(23, 0, -1), at(0))).toBe(0)
})

test('with no hours to show it says why; with some, only that the queue is not there', () => {
  expect(scheduleProblem('no-queue', '14.1', true, true)).toBe('У графіку ДнЕМ немає черги 14.1.')
  expect(scheduleProblem('error', '14.1', true, true)).toBe('')
  expect(scheduleProblem('error', '14.1', false, false)).toMatch(/^Не вдалося завантажити графік\./)
  expect(scheduleProblem('emergency', '14.1', true, false)).toMatch(/^Діють екстрені відключення/)
  expect(scheduleProblem('ok', '14.1', true, false)).toBe('Графіка на сьогодні ще немає.')
  expect(scheduleProblem('ok', '14.1', false, false)).toBe('Завантажую графік…')
})

test('why the charge is not counted ahead', () => {
  expect(chargeWhy('ok', true, false)).toBe('')
  expect(chargeWhy('offline', false, false)).toBe('Підключіть станцію — і тут буде її заряд по годинах.')
  expect(chargeWhy('offline', true, false)).toMatch(/^Станція не на зв’язку/)
  expect(chargeWhy('offline', true, true)).toMatch(/^Жодна станція не на зв’язку/)
  expect(chargeWhy('unknown', true, false)).toMatch(/^Ще не знаю, скільки станція бере сама/)
})
