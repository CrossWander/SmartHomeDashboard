import { describe, expect, test } from 'vitest'
import {
  aheadDay, atClock, formatDuration, headline, nearClock, parseClock, restoreReturn, rememberReturn, runwayOf, vsPowerReturn,
} from './runway'
import { status } from '../fossibot/fixtures'

const at = (h: number, m: number, day = 30) => new Date(2026, 10, day, h, m).getTime()
const now = at(12, 30)

describe('runwayOf', () => {
  test('discharging: ends at now + minutesLeft', () => {
    const r = runwayOf(status({ soc: 41, outTotal: 420, inTotal: 0, minutesLeft: 170 }), now)
    expect(r).toEqual({ kind: 'discharging', minutesLeft: 170, until: new Date(at(15, 20)) })
  })

  test('idle station (both counters 0) is not "until now"', () => {
    expect(runwayOf(status({ minutesLeft: 0, minutesToFull: 0, inTotal: 0, outTotal: 0 }), now)).toEqual({ kind: 'idle' })
  })

  test('no grid, sockets on with nothing plugged in: the station drains itself, with its own time left', () => {
    expect(runwayOf(status({ inTotal: 0, outTotal: 0, gridHz: 0, minutesLeft: 2100 }), now)).toMatchObject({ kind: 'discharging', minutesLeft: 2100 })
    expect(runwayOf(status({ inTotal: 0, outTotal: 0, gridHz: 50, minutesLeft: 2100 }), now)).toEqual({ kind: 'idle' })
    expect(runwayOf(status({ inTotal: 0, outTotal: 0, gridHz: 0, minutesLeft: 0xffff }), now)).toEqual({ kind: 'idle' })
  })

  test('counts to the discharge limit, where the station switches its outputs off, not to an empty battery', () => {
    // 100 minutes to empty at 40 %: three quarters of them are above 10 %.
    const r = runwayOf(status({ soc: 40, floor: 10, outTotal: 420, minutesLeft: 100 }), now)
    expect(r).toEqual({ kind: 'discharging', minutesLeft: 75, until: new Date(at(13, 45)) })
    // At the limit with nothing going out the time is over; still going out under it, the limit does not hold here.
    expect(runwayOf(status({ soc: 10, floor: 10, outTotal: 0, minutesLeft: 100 }), now)).toEqual({ kind: 'idle' })
    expect(runwayOf(status({ soc: 9, floor: 10, outTotal: 50, minutesLeft: 100 }), now)).toMatchObject({ kind: 'discharging', minutesLeft: 100 })
  })

  test('charging: full at now + minutesToFull', () => {
    const r = runwayOf(status({ inTotal: 500, outTotal: 0, minutesToFull: 90 }), now)
    expect(r).toEqual({ kind: 'charging', minutesToFull: 90, fullAt: new Date(at(14, 0)) })
  })
})

describe('headline', () => {
  const dis = (minutesLeft: number, nowMs: number) =>
    headline(runwayOf(status({ outTotal: 35, minutesLeft }), nowMs), nowMs)

  test('same day: just the time', () => {
    expect(dis(170, now)).toEqual({ label: 'Заряду вистачить до', value: '15:20', long: false, by: 'о 15:20' })
  })
  test('past midnight says "завтра"', () => {
    expect(dis(700, at(22, 0))).toEqual({ label: 'Заряду вистачить до', value: 'завтра 09:40', long: false, by: 'завтра о 09:40' })
  })
  test('two calendar days ahead says "післязавтра"', () => {
    expect(dis(47 * 60, at(23, 0))).toMatchObject({ label: 'Заряду вистачить до', value: 'післязавтра 22:00' })
  })
  test('more than two days (or the 65535 "unknown") is not shown as a clock', () => {
    expect(dis(3500, now)).toEqual({ label: 'Заряду вистачить', value: 'понад 2 доби', long: true, by: 'за понад 2 доби' })
    expect(dis(65535, now)).toMatchObject({ label: 'Заряду вистачить', value: 'понад 2 доби' })
  })
  test('with a charge limit below 100 % it says the limit, not "повною"', () => {
    const r = runwayOf(status({ inTotal: 300, minutesToFull: 600 }), at(20, 0))
    expect(headline(r, at(20, 0), 80)).toMatchObject({ label: 'Заряджається — дійде до 80 %', value: 'завтра 06:00', by: 'завтра о 06:00' })
  })
  test('charging full after midnight', () => {
    const r = runwayOf(status({ inTotal: 300, minutesToFull: 600 }), at(20, 0))
    expect(headline(r, at(20, 0))).toMatchObject({ label: 'Заряджається — буде повною', value: 'завтра 06:00' })
  })
  test('charging slower than two days: the value goes on with the label', () => {
    const r = runwayOf(status({ inTotal: 20, minutesToFull: 4000 }), now)
    expect(headline(r, now, 80)).toMatchObject({ label: 'Заряджається — дійде до 80 %', value: 'за понад 2 доби', long: true })
  })
  test('at 100 % still taking power: the BMS evens out the cells, not «буде повною»', () => {
    const r = runwayOf(status({ soc: 100, gridHz: 50, acIn: 112, inTotal: 112, minutesToFull: 1, balancing: true }), at(21, 5))
    expect(headline(r, at(21, 5))).toMatchObject({ label: 'Вирівнює комірки — закінчить', value: '21:06' })
  })
})

describe('parseClock', () => {
  test('later today', () => {
    expect(parseClock('16:00', now)).toEqual(new Date(at(16, 0)))
  })
  test('a time already past today means tomorrow', () => {
    expect(parseClock('01:00', at(22, 0))).toEqual(new Date(at(1, 0, 31)))
  })
})

describe('vsPowerReturn', () => {
  test('power back at 16:00 — 40 min short, keep load at or below 340 W', () => {
    expect(vsPowerReturn(170, 420, now, new Date(at(16, 0)))).toEqual({ reaches: false, marginMin: -40, maxLoadW: 340 })
  })
  test('power back at 15:00 — reaches with 20 min to spare', () => {
    expect(vsPowerReturn(170, 420, now, new Date(at(15, 0)))).toMatchObject({ reaches: true, marginMin: 20 })
  })
  test('what the station spends itself does not shrink with the load: 42 W out + 55 W own, 16 h 56 min left, power in 20 h', () => {
    const in20h = new Date(now + 1200 * 60_000)
    expect(vsPowerReturn(1016, 42, now, in20h).maxLoadW).toBe(30) // as if the whole draw were the appliances
    expect(vsPowerReturn(1016, 42, now, in20h, 55).maxLoadW).toBe(20)
    expect(vsPowerReturn(1016, 42, now, new Date(now + 1600 * 60_000), 55).maxLoadW).toBe(0) // the station alone eats it
  })
})

describe('remembered power-return time', () => {
  test('survives a reload before it comes', () => {
    expect(restoreReturn(rememberReturn('16:00', now), at(13, 0))).toBe('16:00')
  })
  test('is forgotten once it has passed — the next outage starts blank', () => {
    expect(restoreReturn(rememberReturn('16:00', now), at(18, 36))).toBe('')
  })
  test('an evening entry for after midnight is kept overnight', () => {
    expect(restoreReturn(rememberReturn('01:00', at(22, 0)), at(23, 30))).toBe('01:00')
  })
  test('nothing stored, cleared field or old plain "HH:MM" value gives blank', () => {
    expect(restoreReturn(null, now)).toBe('')
    expect(restoreReturn(rememberReturn('', now), now)).toBe('')
    expect(restoreReturn('16:00', now)).toBe('')
  })
})

describe('a moment in a sentence', () => {
  const d = (day: number, h: number, m: number) => new Date(at(h, m, day))
  test('the day goes before the «о» and the «близько»; today has no word', () => {
    expect([d(30, 17, 5), d(31, 9, 40), d(32, 2, 10)].map((x) => atClock(x, now))).toEqual(['о 17:05', 'завтра о 09:40', 'післязавтра о 02:10'])
    expect([d(30, 16, 5), d(31, 2, 10)].map((x) => nearClock(x, now))).toEqual(['близько 16:05', 'завтра близько 02:10'])
  })
  test('the word of the day alone', () => expect([d(30, 23, 0), d(31, 0, 0), d(32, 0, 0)].map((x) => aheadDay(x, now))).toEqual(['', 'завтра', 'післязавтра']))
})

describe('formatDuration', () => {
  test('hours and minutes', () => expect(formatDuration(170)).toBe('2 год 50 хв'))
  test('minutes only', () => expect(formatDuration(40)).toBe('40 хв'))
  test('whole hours', () => expect(formatDuration(120)).toBe('2 год'))
  test('minutes rounded up to the hour make the hour, not «60 хв»', () => {
    expect(formatDuration(119.7)).toBe('2 год')
    expect(formatDuration(59.6)).toBe('1 год')
  })
})
