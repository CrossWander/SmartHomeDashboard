import { describe, expect, test } from 'vitest'
import { houseForecast, type DayView, type Forecast, type Need } from '../devices/core/hourly'
import { clock } from '../devices/core/runway'
import { bandsOf, chargeLine, chargeWhy, compactStatus, dayPos, hourCells, lightRuns, nextNeed, scheduleProblem, seenNote } from './scheduleCompact'

const at = (h: number, m = 0, plus = 0) => new Date(2026, 11, 24 + plus, h, m).getTime()
const day = (outages: [number, number][], plus = 0): DayView => ({
  label: plus ? 'Завтра' : 'Сьогодні',
  start: at(0, 0, plus),
  hours: Array.from({ length: 24 }, (_, h) => ({ t: at(h, 0, plus), light: !outages.some(([a, b]) => h >= a && h < b), soc: 50, empty: false })),
  outages: outages.map(([a, b]) => ({ from: at(a, 0, plus), to: at(b, 0, plus), title: '', times: '' })),
})
const need = (when: string, needs: number, will: number, ok: boolean, tip: string): Need => {
  const now = when.startsWith('зараз')
  return { from: 0, to: 0, when, now, span: when.replace(' — до', ' до'), need: needs, will, ok, tip }
}
const f = (o: Partial<Forecast>): Forecast => ({ days: [], lead: '', verdict: null, socNext: null, charge: 'ok', socNow: null, seenAt: null, chain: [], chargeBy: null, needs: [], ...o })
const lasts = (ok: boolean) => ({ ok, head: '', text: '' })
/** A day of the schedule: its half hours, without light in the hours named. */
const off = (...hours: [number, number][]) => Array.from({ length: 48 }, (_, i) => !hours.some(([a, b]) => i / 2 >= a && i / 2 < b))

test('the outages as bands of the day; a title by the day’s end ends with it, two too near do not both fit', () => {
  const b = (...hours: [number, number][]) => bandsOf(houseForecast({ '2026-12-24': off(...hours) }, at(12), true, []).days[0])
  expect(b([1, 4], [13, 17])).toEqual({
    bands: [{ from: expect.closeTo(100 / 24), to: expect.closeTo(400 / 24), title: 'Без світла 01:00–04:00', times: '01:00–04:00', last: false }, { from: expect.closeTo(1300 / 24), to: expect.closeTo(1700 / 24), title: 'Без світла 13:00–17:00', times: '13:00–17:00', last: false }],
    near: false, line: '01:00–04:00, 13:00–17:00',
  })
  expect(b([13, 17], [22.5, 24]).bands[1]).toMatchObject({ to: 100, last: true, title: 'Без світла з 22:30' })
  expect([b([1.5, 2], [4, 5]).near, b([13, 17], [19, 20.5], [22.5, 24]).near, b([13, 17], [22.5, 24]).near]).toEqual([true, true, false])
  expect(b()).toEqual({ bands: [], near: false, line: '' })
})
test('a longer title needs more room: what fits a card’s two lines does not fit the wall’s one', () => {
  const d = houseForecast({ '2026-12-24': off([1, 2], [4.5, 6]) }, at(12), true, []).days[0]
  expect([bandsOf(d).near, bandsOf(d, 15.5).near]).toEqual([false, true])
})
test('hours nobody knows take a title’s room too', () => {
  expect(bandsOf({ ...day([[2, 4]]), unknown: { from: at(0), to: at(2) } }).near).toBe(true)
  expect(bandsOf({ ...day([[8, 9]]), unknown: { from: at(0), to: at(2) } }).near).toBe(false)
})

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

test('tomorrow under an outage off the schedule has no charge, and it is said why', () => {
  expect(chargeWhy('ok', true, false, true)).toBe('Заряд на завтра не рахую, поки невідомо, коли повернеться світло.')
  expect(chargeWhy('ok', true, false)).toBe('')
  expect(chargeWhy('offline', true, false, true)).toMatch(/не на зв’язку/)
})

const runsOf = (days: Record<string, boolean[]>) => lightRuns(houseForecast(days, at(15, 19), false, []).days).map((r) => [clock(new Date(r.from)), clock(new Date(r.to)), r.light, r.open])
test('runs of light and outages, one over midnight; the end of what is published is open', () => {
  expect(runsOf({ '2026-12-24': off([13.5, 17], [22, 24]), '2026-12-25': off([0, 2]) })).toEqual([
    ['00:00', '13:30', true, false], ['13:30', '17:00', false, false], ['17:00', '22:00', true, false], ['22:00', '02:00', false, false], ['02:00', '00:00', true, true],
  ])
  expect(runsOf({ '2026-12-24': off([0, 24]) })).toEqual([['00:00', '00:00', false, true]])
  expect(runsOf({})).toEqual([])
})

test('an outage off the schedule: open where nobody knows on, then hours neither lit nor dark', () => {
  const calm = { '2026-12-24': off(), '2026-12-25': off([8, 12]) }
  expect(runsOf(calm)).toEqual([
    ['00:00', '15:00', true, false], ['15:00', '00:00', false, true], ['00:00', '08:00', null, false], ['08:00', '12:00', false, false], ['12:00', '00:00', true, true],
  ])
  const fc = houseForecast(calm, at(15, 19), false, [])
  expect(compactStatus(fc, at(15, 19)).title).toBe('За графіком без світла')
  const c = hourCells(fc.days[1], at(15, 19))
  expect([c[7].light, c[8].light, c[12].light]).toEqual([[null, null], [false, false], [true, true]])
  expect(c[7].title).toBe('07:00 — невідомо, чи буде світло, заряд не рахую')
})

describe('chargeLine', () => {
  // An outage 13–17; recorded at 9, 10, 12, 13, 14, 15, a forecast from 16.
  const seen: Record<number, number> = { 9: 100, 10: 100, 12: 89, 13: 68, 14: 55, 15: 48, 16: 31 }
  const charged = (d: DayView, soc: (h: number) => number | null) => ({ ...d, hours: d.hours.map((h, i) => ({ ...h, soc: soc(i) })) })
  const today = charged(day([[13, 17]]), (h) => seen[h] ?? (h > 16 ? 21 : null))
  const fc = f({ days: [today], socNow: 41, socNext: 21 })
  const x = (h: number) => (h / 24) * 100

  test('the charge as a line: broken where nobody recorded, dashed from now, a dot when the light is back', () => {
    const l = chargeLine(today, at(15, 19), fc)
    expect(l.past.map((p) => p.length)).toEqual([2, 5]) // 9, 10 | 12, 13, 14, 15, now
    expect(l.past[1].at(-1)).toEqual(l.at)
    expect(l.ahead[0]).toEqual(l.at)
    expect(l.at).toEqual([x(15 + 19 / 60), 41])
    expect(l.back).toEqual([x(17), 21])
    expect(l.ahead.at(-1)).toEqual([x(23), 21]) // tomorrow is not published: its first hour is not known
  })
  test('with tomorrow published the line reaches midnight, and tomorrow is a forecast whole', () => {
    const next = charged(day([[0, 2]], 1), (h) => 20 - h / 2)
    const both = { ...fc, days: [today, next] }
    expect(chargeLine(today, at(15, 19), both).ahead.at(-1)).toEqual([100, 20])
    const l = chargeLine(next, at(15, 19), both)
    expect(l).toMatchObject({ past: [], at: null, back: null })
    expect([l.ahead.length, l.ahead[0], l.ahead.at(-1)]).toEqual([24, [0, 20], [x(23), 8.5]])
  })
  test('the light back at the half hour: the line turns there, not at the hour', () => {
    const half = { ...today, outages: [{ from: at(13), to: at(17, 30), title: '', times: '' }] }
    expect(chargeLine(half, at(15, 19), { ...fc, days: [half] }).ahead.map((p) => p[0]).slice(1, 5)).toEqual([x(16), x(17), x(17.5), x(18)])
  })
  test('the present hour not recorded: now stands apart from the line', () => {
    const gap = charged(today, (h) => (h === 15 ? null : today.hours[h].soc))
    const l = chargeLine(gap, at(15, 19), { ...fc, days: [gap] })
    expect(l.past.at(-1)).toHaveLength(3) // 12, 13, 14
    expect(l.at?.[1]).toBe(41)
  })
  test('no charge counted: no line ahead and no dot; with light no «back»', () => {
    const none = charged(today, (h) => (h > 15 ? null : today.hours[h].soc))
    expect(chargeLine(none, at(15, 19), { ...fc, days: [none], charge: 'offline', socNow: null, socNext: null })).toMatchObject({ ahead: [], at: null, back: null })
    expect(chargeLine(none, at(15, 19), { ...fc, days: [none], charge: 'unknown', socNext: null })).toMatchObject({ ahead: [], at: [x(15 + 19 / 60), 41], back: null })
    expect(chargeLine(today, at(18), { ...fc, socNext: 76 }).back).toBeNull()
  })
})

describe('compactStatus', () => {
  test('in an outage: without light until it ends, the charge now to the charge then', () => {
    const s = compactStatus(f({ days: [day([[13, 17]])], socNow: 41, socNext: 21, verdict: lasts(true), needs: [need('зараз — до 17:00', 31, 41, true, '')] }), at(15, 19))
    expect(s).toEqual({ title: 'Без світла до 17:00', what: 'Без світла', till: 'до 17:00', dark: true, pill: { text: '41 % → ≈ 21 % ✓', ok: true }, warn: null, short: null })
  })
  test('with light: until the next outage, and the charge there will be by it', () => {
    const s = compactStatus(f({ days: [day([[13, 17]])], socNow: 62, socNext: 76, verdict: lasts(true) }), at(9))
    expect([s.title, s.what, s.till, s.dark, s.pill?.text]).toEqual(['Світло є до 13:00', 'Світло є', 'до 13:00', false, '62 % → ≈ 76 % ✓'])
  })
  test('with light and the next outage tomorrow: light until tomorrow’s time', () =>
    expect(compactStatus(f({ days: [day([[13, 17]]), day([[0, 2]], 1)] }), at(18, 12)).title).toBe('Світло є до завтра 00:00'))
  test('an outage over midnight ends tomorrow; with tomorrow not published nobody knows when', () => {
    expect(compactStatus(f({ days: [day([[22, 24]]), day([[0, 2]], 1)] }), at(23)).title).toBe('Без світла до завтра 02:00')
    expect(compactStatus(f({ days: [day([[22, 24]])] }), at(23))).toMatchObject({ title: 'Без світла', what: 'Без світла', till: '' })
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
    expect(compactStatus(f({ days: [day([])], needs: [now, tomorrow] }), at(15, 19))).toMatchObject({ warn: 'Зараз до 17:00 — тримайте навантаження до 360 W', short: now })
  })
  test('nothing to say of the outage: the charge alone, neither good nor bad; not known, no badge', () => {
    expect(compactStatus(f({ days: [day([[13, 17]])], charge: 'unknown', socNow: 41 }), at(15, 19)).pill).toEqual({ text: '41 %', ok: null })
    expect(compactStatus(f({ days: [day([[13, 17]])], charge: 'offline' }), at(15, 19)).pill).toBeNull()
  })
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
