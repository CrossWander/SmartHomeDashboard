import { describe, expect, test } from 'vitest'
import { houseForecast } from '../../devices/core/hourly'
import type { Input } from '../../devices/core/overview'
import type { Status } from '../../devices/fossibot/protocol'
import { decodeSettings } from '../../devices/fossibot/protocol'
import { regsFrom, status } from '../../devices/fossibot/fixtures'
import { cutAt, wallFlow, wallHead, wallStation } from './wallWords'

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

describe('a station of Halcyon’s wall', () => {
  const limit = (pct: number) => decodeSettings(regsFrom({ 66: 100, 67: pct * 10 }))
  const say = (over: Partial<Input>) => {
    const { name, soc, ...rest } = wallStation(input(over), 'Кухня')
    expect([name, soc]).toEqual(['Кухня', over.status === null ? null : Math.round((over.status ?? onBattery()).soc)])
    return rest
  }
  const grid = (f: Partial<Status>) => status({ soc: 55, gridHz: 50, inTotal: 0, outTotal: 0, ...f })

  test('from the battery: till when, and what it gives', () => {
    expect(say({})).toEqual({ tone: 'off', low: false, main: 'вистачить до 17:45', sub: 'віддає 420 W', warn: null })
    expect(say({ status: onBattery({ minutesLeft: 3000 }) }).main).toBe('вистачить понад 2 доби')
    expect(say({ status: onBattery({ minutesLeft: 600 }) }).main).toBe('вистачить до завтра 01:19')
  })
  test('it runs out before the light is back: said; with light in the house there is nothing to wait for', () => {
    expect(say({ returnAt: new Date(at(18)) }).warn).toBe('сяде раніше за світло')
    expect(say({ returnAt: new Date(at(17)) }).warn).toBe(null)
    expect(say({ returnAt: new Date(at(18)), status: onBattery({ gridHz: 50 }) }).warn).toBe(null)
  })
  test('little left: at 20 %, not at 21 %', () => {
    expect(say({ status: onBattery({ soc: 20 }) }).low).toBe(true)
    expect(say({ status: onBattery({ soc: 21 }) }).low).toBe(false)
  })
  test('at the discharge limit, where it gives nothing any more: empty', () =>
    expect(say({ status: { ...onBattery({ soc: 10, outTotal: 0, inTotal: 0, minutesLeft: 12 }), floor: 10 } })).toEqual({ tone: 'off', low: true, main: 'розряджена', sub: 'нічого не віддає', warn: null }))
  test('charging: when it is full, to the limit or from the sun, and with how much', () => {
    expect(say({ status: grid({ inTotal: 350, minutesToFull: 241 }) })).toEqual({ tone: 'charge', low: false, main: 'заряджається', sub: 'повна о 19:20 · +350 W', warn: null })
    expect(say({ status: grid({ inTotal: 350, minutesToFull: 241 }), settings: limit(80) }).sub).toBe('до 80 % о 19:20 · +350 W')
    expect(say({ status: grid({ gridHz: 0, inTotal: 180, minutesToFull: 600 }) }).sub).toBe('від сонця · повна завтра о 01:19 · +180 W')
    expect(say({ status: grid({ inTotal: 60, minutesToFull: 4000 }) }).sub).toBe('повна за понад 2 доби · +60 W')
    expect(say({ status: grid({ soc: 100, inTotal: 60, minutesToFull: 12, balancing: true }) })).toMatchObject({ tone: 'charge', main: 'вирівнює комірки', sub: 'закінчить о 15:31 · +60 W' })
  })
  test('on the grid with nothing to charge', () => {
    expect(say({ status: grid({ soc: 100 }) })).toEqual({ tone: 'charge', low: false, main: 'заряджена', sub: 'живиться від мережі', warn: null })
    expect(say({ status: grid({ soc: 80 }), settings: limit(80) }).main).toBe('заряджена')
    expect(say({ status: grid({}) })).toEqual({ tone: 'idle', low: false, main: 'не заряджається', sub: 'живиться від мережі', warn: null })
  })
  test('idle without the grid: gives nothing, or the sun covers it', () => {
    expect(say({ status: onBattery({ outTotal: 0, inTotal: 0, minutesLeft: 0 }) })).toEqual({ tone: 'idle', low: false, main: 'не розряджається', sub: 'нічого не віддає', warn: null })
    expect(say({ status: onBattery({ outTotal: 90, inTotal: 90, minutesLeft: 0 }) }).sub).toBe('від сонця · віддає 90 W')
  })
  test('off line: its last charge and when it is from; nothing as if now', () => {
    expect(say({ state: 'reconnecting', lastUpdate: at(15, 7) })).toEqual({ tone: 'old', low: false, main: 'немає зв’язку', sub: 'дані 12 хв тому', warn: null })
    expect(say({ state: 'idle', lastUpdate: null })).toMatchObject({ tone: 'old', main: 'не підключено', sub: '' })
  })
  test('no reading yet', () => {
    expect(say({ status: null, state: 'idle' })).toEqual({ tone: 'old', low: false, main: 'не підключено', sub: 'підключіть станцію', warn: null })
    expect(say({ status: null, state: 'connecting' })).toMatchObject({ main: 'підключення…', sub: '' })
  })
})

test('what the stations give and take: what matters now comes first', () => {
  const s = { many: true, sunW: 0, inW: 350, useW: 420, soc: 50, kwh: 2, capKwh: 4 }
  expect(wallFlow(s, 'off', 2)).toEqual([{ verb: 'Станції віддають', w: 420 }, { verb: 'отримують', w: 350 }])
  expect(wallFlow(s, 'on', 2)).toEqual([{ verb: 'Станції отримують', w: 350 }, { verb: 'віддають', w: 420 }])
  expect(wallFlow(s, 'off', 1)).toEqual([{ verb: 'Станція віддає', w: 420 }, { verb: 'отримує', w: 350 }])
})

test('a time set apart in its phrase, wherever the language puts it', () => {
  expect(cutAt('Next outage — tomorrow at 08:00, for 4 h', '08:00')).toEqual({ before: 'Next outage — tomorrow at ', time: '08:00', after: ', for 4 h' })
  expect(cutAt('08:00', '08:00')).toEqual({ before: '', time: '08:00', after: '' })
})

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
