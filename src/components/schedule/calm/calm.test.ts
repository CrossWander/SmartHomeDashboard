import { describe, expect, test } from 'vitest'
import { houseForecast } from '../../../devices/core/hourly'
import { lightAt, type ScheduleDays } from '../../../devices/core/schedule'
import { calmDay, dueSince, sunTimes } from './calm'

const at = (h: number, m = 0, plus = 0) => new Date(2026, 11, 24 + plus, h, m).getTime()
/** A day of the schedule: its half hours, without light in the hours named. */
const off = (...hours: [number, number][]) => Array.from({ length: 48 }, (_, i) => !hours.some(([a, b]) => i / 2 >= a && i / 2 < b))
const [today, tomorrow] = ['2026-12-24', '2026-12-25']

describe('a calm day: light till midnight', () => {
  const calm = (days: ScheduleDays, now: number, o: { light?: boolean | null; wasOff?: boolean } = {}) => {
    const light = o.light === undefined ? true : o.light
    return calmDay(houseForecast(days, now, light, []), now, { offPlan: light !== lightAt(days, now), wasOff: o.wasOff ?? false })
  }
  test('nothing ahead today; what of tomorrow is known', () => {
    expect(calm({ [today]: off() }, at(15))).toEqual({ title: 'За графіком світло є до кінця дня', note: 'Сьогодні без відключень', only: null, soon: false, seen: false })
    expect(calm({ [today]: off(), [tomorrow]: off() }, at(15))).toMatchObject({ note: 'Сьогодні й завтра без відключень' })
    expect(calm({ [today]: off(), [tomorrow]: off([8, 12], [16, 20]) }, at(15))).toMatchObject({ note: 'Завтра без світла 08:00–12:00, 16:00–20:00', only: null, soon: false })
  })
  test('today’s outages are over, by the schedule or as the stations saw it', () => {
    expect(calm({ [today]: off([9, 13]) }, at(13))).toMatchObject({ note: 'На сьогодні відключення позаду' })
    expect(calm({ [today]: off([9, 13]) }, at(12, 59), { light: false })).toBeNull()
    expect(calm({ [today]: off(), [tomorrow]: off() }, at(15), { wasOff: true })).toMatchObject({ note: 'На сьогодні відключення позаду' })
  })
  test('tomorrow’s outage is said over today’s, and stands out when near', () => {
    expect(calm({ [today]: off([9, 13]), [tomorrow]: off([0, 2]) }, at(20, 59))).toMatchObject({ note: 'Завтра без світла 00:00–02:00', only: at(0, 0, 1), soon: false })
    expect(calm({ [today]: off(), [tomorrow]: off([0, 2]) }, at(21, 1))).toMatchObject({ soon: true })
  })
  test('not till the end of the day: an outage hours away, no schedule', () => {
    expect(calm({ [today]: off([20, 22]) }, at(9))).toBeNull()
    expect(calm({ [today]: off([23.5, 24]) }, at(9))).toBeNull()
    expect(calm({}, at(9))).toBeNull()
  })
  test('the station is believed over the schedule: on battery there is no calm, nor in light that may still go', () => {
    expect(calm({ [today]: off() }, at(15), { light: false })).toBeNull()
    expect(calm({ [today]: off([13, 17]) }, at(15), { light: true })).toBeNull()
  })
  test('a station on line sees the light: not only by the schedule', () => {
    const as = { offPlan: false, wasOff: false }
    const f = { ...houseForecast({ [today]: off() }, at(15), true, []), charge: 'ok' as const }
    expect(calmDay(f, at(15), as)).toMatchObject({ title: 'Світло є до кінця дня', seen: true })
    expect(calmDay({ ...f, seenAt: at(9) }, at(15), as)!.title).toBe('За графіком світло є до кінця дня')
  })
})

test('since when there is light by the schedule, when an outage of it has just ended', () => {
  const days = { [today]: off([0, 1], [11, 15]) }
  expect(dueSince(days, at(15, 5))).toBe(at(15))
  expect(dueSince(days, at(16, 59))).toBe(at(15))
  expect(dueSince(days, at(17, 1))).toBeNull()
  expect(dueSince(days, at(14, 59))).toBeNull()
  expect(dueSince({ [today]: off() }, at(1))).toBeNull() // yesterday is not known
  expect(dueSince({}, at(1))).toBeNull()
})

test('sunrise and sunset over Dnipro, within some minutes', () => {
  const near = (a: number, b: number) => expect(Math.abs(a - b) / 60_000, new Date(a).toISOString()).toBeLessThan(5)
  const winter = sunTimes(Date.UTC(2026, 11, 21, 10))
  near(winter.rise, Date.UTC(2026, 11, 21, 5, 27))
  near(winter.set, Date.UTC(2026, 11, 21, 13, 45))
  const summer = sunTimes(Date.UTC(2026, 5, 21, 10))
  near(summer.rise, Date.UTC(2026, 5, 21, 1, 36))
  near(summer.set, Date.UTC(2026, 5, 21, 17, 46))
})
