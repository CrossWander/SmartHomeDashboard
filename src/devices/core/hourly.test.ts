import { describe, expect, test } from 'vitest'
import { ref } from 'vue'
import { decodeSettings } from '../fossibot/protocol'
import { regsFrom, status } from '../fossibot/fixtures'
import { batteryOf, houseForecast, type Battery } from './hourly'
import type { Point } from './history'
import type { Station } from './station'

const half = (hm: string) => {
  const [h, m] = hm.split(':').map(Number)
  return (h * 60 + m) / 30
}
/** A day with power but in the given hours. */
const cells = (...off: [string, string][]) => {
  const c = Array<boolean>(48).fill(true)
  for (const [a, b] of off) for (let i = half(a); i < half(b); i++) c[i] = false
  return c
}
const days = { '2026-12-08': cells(['14:00', '18:00'], ['21:30', '24:00']), '2026-12-09': cells(['00:00', '01:00'], ['08:00', '11:30']) }
const at = (h: number, m: number, d = 8) => new Date(2026, 11, d, h, m).getTime()
// 0,2 % a minute of charge; 50 W of appliances and 45 W of the station itself: 95 W, 4,6 % an hour.
const one: Battery = { name: 'F2400', capacityWh: 2048, soc: 62, chargeLimit: 100, dischargeLimit: 10, chargeRate: 0.2, loadW: 50, ownW: 45, plugged: true }
// 31 % that reaches only 40 % by 14:00, with 250 W of appliances.
const low: Battery = { ...one, soc: 31, chargeRate: 9 / 130, loadW: 250 }

describe('houseForecast', () => {
  test('each published day whole, hour by hour; the outages as they are, to the half hour', () => {
    const f = houseForecast(days, at(11, 50), true, [one])
    expect(f.days.map((d) => [d.label, d.start, d.hours.length])).toEqual([['Сьогодні', at(0, 0), 24], ['Завтра', at(0, 0, 9), 24]])
    const today = f.days[0]
    expect(today.hours.map((h) => (h.light ? 1 : 0)).join('')).toBe('111111111111110000111100')
    expect(today.outages).toEqual([
      { from: at(14, 0), to: at(18, 0), title: 'Без світла 14:00–18:00' },
      { from: at(21, 30), to: at(0, 0, 9), title: 'Без світла 21:30–01:00' },
    ])
    expect(f.days[1].outages[0]).toEqual({ from: at(0, 0, 9), to: at(1, 0, 9), title: 'Без світла до 01:00' })
    const alone = houseForecast({ '2026-12-08': days['2026-12-08'] }, at(11, 50), true, [one])
    expect(alone.days).toHaveLength(1) // tomorrow not published yet
    expect(alone.days[0].outages[1].title).toBe('Без світла з 21:30')
  })

  test('the charge: as recorded until now, then charging while there is power, the appliances and the station itself while there is none', () => {
    const f = houseForecast(days, at(11, 50), true, [one], (t) => (t === at(9, 0) ? 55 : null))
    const h = f.days[0].hours
    expect([h[8].soc, h[9].soc, h[11].soc]).toEqual([null, 55, null]) // the site was open at 9:00 only
    expect(h.slice(12).map((x) => x.soc)).toEqual([64, 76, 88, 83, 79, 74, 69, 81, 93, 100, 98, 93])
    expect(f.days[1].hours[0].soc).toBe(88)
    expect(f.lead).toBe('О 14:00 світло зникне на 4 год.')
    expect(f.verdict).toEqual({ ok: true, head: 'Заряду вистачить:', text: 'о 14:00 у станції буде близько 88 %, а коли світло повернеться о 18:00 — близько 69 %.' })
  })

  test('another day is said before the «о»: «завтра о 01:00», never «о завтра 01:00»', () => {
    expect(houseForecast(days, at(19, 0), true, [one]).verdict?.text).toMatch(/коли світло повернеться завтра о 01:00 — близько/)
    expect(houseForecast(days, at(23, 0), false, [one]).lead).toBe('Зараз світла немає — за графіком повернеться завтра о 01:00.')
    const late = { '2026-12-08': cells(), '2026-12-09': cells(['08:00', '11:30']) }
    expect(houseForecast(late, at(20, 0), true, [one]).lead).toBe('Завтра о 08:00 світло зникне на 3 год 30 хв.')
    expect(houseForecast(late, at(20, 0), true, [{ ...low, soc: 20, chargeRate: 0 }]).verdict?.text).toMatch(/^завтра близько 08:42 станція розрядиться/)
  })

  test('short of the return: when the station reaches its discharge limit, and what load would last', () => {
    const f = houseForecast(days, at(11, 50), true, [low])
    expect(f.verdict).toEqual({
      ok: false,
      head: 'Заряду не вистачить:',
      text: 'близько 16:05 станція розрядиться до 10 % і вимкне розетки — за 1 год 55 хв до світла. Щоб вистачило, тримайте навантаження до 100 W.',
    })
    expect([f.days[0].hours[16], f.days[0].hours[17]]).toMatchObject([{ soc: 11, empty: false }, { soc: 10, empty: true }])
  })

  test('an outage now, off the schedule too: it lasts until the schedule changes, then the schedule goes on', () => {
    const f = houseForecast(days, at(11, 50), false, [{ ...one, soc: 80 }])
    expect(f.lead).toBe('Зараз світла немає — за графіком повернеться о 18:00.')
    // When it went is not in the schedule: from the half hour now, said as «до».
    expect(f.days[0].outages[0]).toEqual({ from: at(11, 30), to: at(18, 0), title: 'Без світла до 18:00' })
    expect(f.days[0].hours[11].light).toBe(true) // 11:00 by the schedule: the site does not know better
    expect(f.verdict?.text).toBe('коли світло повернеться о 18:00, у станції буде близько 51 %.')
  })

  test('the whole house: the charge adds up over the stations, the one that runs out is named', () => {
    const f = houseForecast(days, at(11, 50), true, [one, { ...low, name: 'Кухня' }])
    expect(f.days[0].hours[14].soc).toBe(64) // 88 % and 40 % of the same capacity
    expect(f.verdict?.text).toMatch(/^близько 16:05 Кухня розрядиться до 10 % і вимкне розетки/)
  })

  test('no station on line, or what one spends itself not known yet: the schedule alone, no verdict', () => {
    const none = houseForecast(days, at(11, 50), null, [])
    expect(none.charge).toBe('offline')
    expect(none.verdict).toBeNull()
    expect(none.days[0].hours.every((h) => h.soc === null)).toBe(true)
    expect(none.lead).toBe('О 14:00 світло зникне на 4 год.')
    expect(houseForecast(days, at(11, 50), true, [{ ...one, ownW: null }]).charge).toBe('unknown')
  })

  test('no outage in the published days', () => {
    const f = houseForecast({ '2026-12-08': cells(), '2026-12-09': cells() }, at(11, 50), true, [one])
    expect(f.lead).toBe('Відключень за графіком найближчим часом немає.')
    expect(f.verdict).toBeNull()
    expect(f.chain.slice(1)).toEqual([{ icon: 'later', when: 'до кінця завтра', text: 'без відключень', warn: false }])
  })

  test('folded: now, then the next two things that happen, the charge at each', () => {
    expect(houseForecast(days, at(11, 50), true, [one]).chain).toEqual([
      { icon: 'on', when: 'зараз', text: 'світло є · 62 %', warn: false },
      { icon: 'off', when: 'о 14:00', text: 'світло зникне на 4 год · ≈88 %', warn: false },
      { icon: 'on', when: 'о 18:00', text: 'світло повернеться · ≈69 %', warn: false },
    ])
    // The station runs out before the power is back: that comes next.
    expect(houseForecast(days, at(11, 50), true, [low]).chain.slice(1)).toEqual([
      { icon: 'off', when: 'о 14:00', text: 'світло зникне на 4 год · ≈40 %', warn: false },
      { icon: 'empty', when: 'близько 16:05', text: 'станція сяде до 10 %', warn: true },
    ])
    // An outage now says since when, by the schedule; another day is said before the «о».
    expect(houseForecast(days, at(23, 0), false, [one]).chain).toEqual([
      { icon: 'off', when: 'зараз · з 21:30', text: 'без світла · 62 %', warn: false },
      { icon: 'on', when: 'завтра о 01:00', text: 'світло повернеться · ≈53 %', warn: false },
      { icon: 'off', when: 'завтра о 08:00', text: 'світло зникне на 3 год 30 хв · ≈100 %', warn: false },
    ])
  })

  test('folded, with less known: off the schedule, no station, tomorrow not published', () => {
    expect(houseForecast(days, at(11, 50), false, [one]).chain[0].when).toBe('зараз') // when it went is not known
    const none = houseForecast(days, at(11, 50), null, []).chain
    expect(none.map((s) => s.text)).toEqual(['за графіком світло є', 'світло зникне на 4 год', 'світло повернеться'])
    const alone = houseForecast({ '2026-12-08': days['2026-12-08'] }, at(19, 0), true, [one]).chain
    expect(alone.slice(1).map((s) => [s.when, s.text.replace(/ · .*/, '')])).toEqual([['о 21:30', 'світло зникне'], ['завтра', 'графік ще не вийшов']])
  })
})

describe('batteryOf', () => {
  const settings = decodeSettings(regsFrom({ 13: 5, 66: 100, 67: 1000 })) // 1100 W, limits 10 % and 100 %
  const station = (s: unknown, state = 'connected', history: Point[] = []) =>
    ({
      status: ref(s), settings: ref(settings), state: ref(state), history: ref(history), deviceName: ref('POWER-0084'),
      driver: { id: 'batt-test', model: 'FOSSiBOT F2400', capacityWh: 2048, acOn: () => true },
    }) as unknown as Station

  test('charging at the station’s own pace while it charges; at the set grid power otherwise', () => {
    const charging = status({ soc: 62, gridHz: 50, acIn: 500, inTotal: 500, outTotal: 50, minutesToFull: 190 })
    expect(batteryOf(station(charging), at(11, 50), days)).toMatchObject({ soc: 62, chargeRate: 0.2, loadW: 50, chargeLimit: 100, dischargeLimit: 10, plugged: true })
    const onBattery = status({ soc: 80, outTotal: 50, minutesLeft: 1640 })
    expect(batteryOf(station(onBattery), at(11, 50), days)).toMatchObject({ ownW: 10 })
    expect(batteryOf(station(onBattery, 'reconnecting'), at(11, 50), days)).toBeNull()
  })

  test('charged by the grid only when plugged in: the grid seen now, else the last time the schedule had power says', () => {
    const onBattery = status({ soc: 80, outTotal: 50, minutesLeft: 1640 })
    const pt = (h: number, grid: boolean) => ({ t: at(h, 0), soc: 80, inW: 0, outW: 50, grid })
    // The grid seen at 9:00, none at 11:00 with power by the schedule: the charger was pulled out.
    expect(batteryOf(station(onBattery, 'connected', [pt(9, true), pt(11, false)]), at(11, 50), days)).toMatchObject({ plugged: false, chargeRate: 0 })
    // None at 15:00 says nothing, the schedule had no power then; the grid seen at 11:00: plugged in, at the set grid power.
    const back = batteryOf(station(onBattery, 'connected', [pt(11, true), pt(15, false)]), at(15, 50), days)!
    expect(back.plugged).toBe(true)
    expect(back.chargeRate).toBeCloseTo((1100 / 2048) * 100 / 60)
    expect(batteryOf(station(onBattery), at(11, 50), days)).toMatchObject({ plugged: null, chargeRate: 0 }) // never seen with power
  })
})
