import { describe, expect, test } from 'vitest'
import { houseForecast } from '../../devices/core/hourly'
import type { Input } from '../../devices/core/overview'
import type { Status } from '../../devices/fossibot/protocol'
import { status } from '../../devices/fossibot/fixtures'
import { wallHead } from './wallWords'

const at = (h: number, m = 0, plus = 0) => new Date(2026, 11, 24 + plus, h, m).getTime()
const now = at(15, 19)
const onBattery = (f: Partial<Status> = {}) => status({ soc: 41, outTotal: 420, minutesLeft: 146, gridHz: 0, ...f })
const charging = status({ soc: 55, gridHz: 50, inTotal: 1100, outTotal: 150, minutesToFull: 48 })
const input = (over: Partial<Input> = {}): Input => ({
  status: onBattery(), settings: null, state: 'connected', now, lastUpdate: now, offSince: null, returnAt: null, name: 'FOSSiBOT F2400', capacityWh: 2048, ...over,
})
/** A day of the schedule: its half hours, without light in the hours named. */
const off = (...hours: [number, number][]) => Array.from({ length: 48 }, (_, i) => !hours.some(([a, b]) => i / 2 >= a && i / 2 < b))
const TODAY = off([13, 17])
const days = (light: boolean, t = now, tomorrow: boolean[] | null = off([0, 2])) => houseForecast({ '2026-12-24': TODAY, ...(tomorrow && { '2026-12-25': tomorrow }) }, t, light, []).days

describe('the headline of Halcyon’s wall', () => {
  const back = new Date(at(17))
  test('without light: how long, when it is due by the schedule and in how long', () =>
    expect(wallHead({ list: [input({ offSince: at(12, 27), returnAt: back })], days: days(false), scheduled: true })).toEqual({
      tone: 'off', badge: 'Від станції', title: 'Світла немає', long: '2 год 52 хв', text: null,
      next: { before: 'За графіком повернеться о ', time: '17:00', after: ' — ще 1 год 41 хв' },
    }))
  test('a return on another day says which', () =>
    expect(wallHead({ list: [input({ returnAt: new Date(at(2, 0, 1)), now: at(23) })], days: [], scheduled: true }).next).toEqual({ before: 'За графіком повернеться завтра о ', time: '02:00', after: ' — ще 3 год' }))
  test('a return the user typed in is a promise, not the schedule', () =>
    expect(wallHead({ list: [input({ returnAt: back })], days: days(false), scheduled: false }).next!.before).toBe('Обіцяють повернути о '))
  test('nobody knows when the light is back: said so', () =>
    expect(wallHead({ list: [input()], days: [], scheduled: false })).toMatchObject({ long: null, next: null, text: 'Коли повернеться — невідомо' }))
  test('several stations: the badge says so, the outage is from the one that has watched longest', () =>
    expect(wallHead({ list: [input({ offSince: at(14) }), input({ offSince: at(13) })], days: [], scheduled: false })).toMatchObject({ badge: 'Від станцій', long: '2 год 19 хв' }))

  const on = (over: Partial<Input> = {}) => input({ status: charging, now: at(18, 12), ...over })
  test('with light: since when, and the next outage with how long', () => {
    expect(wallHead({ list: [on({ onSince: at(17) })], days: days(true, at(18, 12)), scheduled: false })).toEqual({
      tone: 'on', badge: 'Від мережі', title: 'Світло є', long: '1 год 12 хв', text: null,
      next: { before: 'Наступне відключення — завтра о ', time: '00:00', after: ', на 2 год' },
    })
    expect(wallHead({ list: [on({ onSince: null })], days: days(true, at(18, 12)), scheduled: false }).long).toBe(null)
  })
  test('an outage whose end nobody knows has no length', () =>
    expect(wallHead({ list: [on()], days: days(true, at(18, 12), off([20, 24])), scheduled: false }).next).toEqual({ before: 'Наступне відключення — завтра о ', time: '20:00', after: '' }))
  test('no outage ahead: till when the schedule says so; no schedule: nothing', () => {
    const text = (tomorrow: boolean[] | null) => wallHead({ list: [on()], days: days(true, at(18, 12), tomorrow), scheduled: false }).text
    expect(text(off())).toBe('До кінця завтра відключень за графіком немає')
    expect(text(null)).toBe('До кінця дня відключень за графіком немає')
    expect(wallHead({ list: [on()], days: [], scheduled: false })).toMatchObject({ next: null, text: null })
  })
  test('a station lost: its last charge, the number not torn from its %', () =>
    expect(wallHead({ list: [input({ state: 'reconnecting', lastUpdate: at(14, 32) })], days: days(false), scheduled: true })).toMatchObject({ tone: 'none', badge: null, title: 'Немає зв’язку зі станцією', long: null, next: null, text: 'Останні дані о 14:32: заряд 41\u00a0%.' }))
  test('no reading: what the banner says, with no badge', () =>
    expect(wallHead({ list: [input({ status: null, state: 'idle', blank: true })], days: [], scheduled: false })).toEqual({
      tone: 'none', badge: null, title: 'Станцій ще немає', long: null, next: null, text: 'Додайте станцію — тут буде видно, чи є світло і на скільки вистачить заряду.',
    }))
})
