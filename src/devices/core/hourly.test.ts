import { describe, expect, test } from 'vitest'
import { ref } from 'vue'
import { decodeSettings } from '../fossibot/protocol'
import { regsFrom, status } from '../fossibot/fixtures'
import { batteryOf, chargePlan, houseForecast, type Battery } from './hourly'
import { runwayOf, vsPowerReturn } from './runway'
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
  test('a station already below its discharge limit stays where it is in an outage, not pushed up to the limit', () => {
    // 5 % against a 10 % limit, at 15:00 inside the 14:00–18:00 outage.
    const f = houseForecast(days, at(15, 0), false, [{ ...one, soc: 5 }])
    const hours = f.days[0].hours.filter((h) => h.t > at(15, 0) && h.t < at(18, 0))
    expect(hours.length).toBeGreaterThan(0)
    for (const h of hours) expect(h.soc).toBeLessThanOrEqual(5)
  })
  test('each published day whole, hour by hour; the outages as they are, to the half hour', () => {
    const f = houseForecast(days, at(11, 50), true, [one])
    expect(f.days.map((d) => [d.label, d.start, d.hours.length])).toEqual([['Сьогодні', at(0, 0), 24], ['Завтра', at(0, 0, 9), 24]])
    const today = f.days[0]
    expect(today.hours.map((h) => (h.light ? 1 : 0)).join('')).toBe('111111111111110000111100')
    expect(today.outages).toEqual([
      { from: at(14, 0), to: at(18, 0), title: 'Без світла 14:00–18:00', times: '14:00–18:00' },
      { from: at(21, 30), to: at(0, 0, 9), title: 'Без світла 21:30–01:00', times: '21:30–01:00' },
    ])
    expect(f.days[1].outages[0]).toEqual({ from: at(0, 0, 9), to: at(1, 0, 9), title: 'Без світла до 01:00', times: 'до 01:00' })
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
    expect(f.socNext).toBe(88) // the charge when the light next changes: at 14:00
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
    expect(f.days[0].outages[0]).toEqual({ from: at(11, 30), to: at(18, 0), title: 'Без світла до 18:00', times: 'до 18:00' })
    expect(f.days[0].hours[11].light).toBe(true) // 11:00 by the schedule: the site does not know better
    expect(f.verdict?.text).toBe('коли світло повернеться о 18:00, у станції буде близько 51 %.')
  })

  // Power by the schedule from 18:00 today to 08:00 tomorrow; at 19:00 there is none.
  const calm = { '2026-12-08': cells(['14:00', '18:00']), '2026-12-09': cells(['08:00', '11:30']) }
  const light = (d: { hours: { light: boolean | null }[] }) => d.hours.map((h) => (h.light === null ? '?' : h.light ? 1 : 0)).join('')

  test('off the schedule nobody knows till when: tomorrow, up to what the schedule changes, is neither light nor an outage', () => {
    const f = houseForecast(calm, at(19, 0), false, [one])
    expect(f.lead).toBe('Зараз світла немає — це поза графіком, тож коли повернеться, невідомо.')
    expect([f.verdict, f.needs]).toEqual([null, []])
    expect(f.days[0].outages.at(-1)).toEqual({ from: at(19, 0), to: at(0, 0, 9), title: 'Без світла', times: '' })
    expect(f.days[0].unknown).toBeUndefined()
    expect(f.days[0].hours[23].soc).toBeLessThan(62) // today it is counted on, as if the light did not return
    expect(f.days[1].unknown).toEqual({ from: at(0, 0, 9), to: at(8, 0, 9) })
    expect(f.days[1].outages).toEqual([{ from: at(8, 0, 9), to: at(11, 30, 9), title: 'Без світла 08:00–11:30', times: '08:00–11:30' }])
    expect(light(f.days[1])).toBe('????????0000111111111111')
    expect(f.days[1].hours.every((h) => h.soc === null)).toBe(true)
    expect(f.chain.slice(1).map((s) => `${s.when} ${s.text}`)).toEqual(['далі коли повернеться — невідомо'])
    // No outage in the schedule at all: the whole day.
    const clear = houseForecast({ '2026-12-08': cells(), '2026-12-09': cells() }, at(19, 0), false, [one])
    expect(clear.days[1].unknown).toEqual({ from: at(0, 0, 9), to: at(0, 0, 10) })
    expect(clear.days[1].outages).toEqual([])
  })

  test('the return somebody promised: the outage lasts to that minute, then the schedule goes on, and the charge is counted', () => {
    const f = houseForecast(calm, at(19, 0), false, [one], undefined, at(22, 45))
    expect(f.lead).toBe('Зараз світла немає — обіцяють повернути о 22:45.')
    expect(f.verdict?.text).toMatch(/^коли світло повернеться о 22:45, у станції буде близько \d+ %\.$/)
    expect(f.days[0].outages.at(-1)).toEqual({ from: at(19, 0), to: at(22, 45), title: 'Без світла до 22:45', times: 'до 22:45' })
    expect(f.days[1].unknown).toBeUndefined()
    expect(light(f.days[0])).toBe('111111111111110000100001')
    expect(light(f.days[1])).toBe('111111110000111111111111')
    expect(f.needs.map((n) => n.when)).toEqual(['зараз — до 22:45', 'завтра 08:00–11:30'])
    expect(f.chain[1]).toMatchObject({ when: 'о 22:45', icon: 'on' })
    // The charge falls to that minute and climbs from it.
    expect(f.socNext).toBeLessThan(f.days[0].hours[22].soc!)
    expect(f.days[0].hours[23].soc).toBeGreaterThan(f.socNext!)
  })

  test('a promised return inside a planned outage gives way to it; typed in a planned outage it wins, earlier or later', () => {
    expect(houseForecast(days, at(19, 0), false, [one], undefined, at(21, 45)).lead).toBe('Зараз світла немає — за графіком повернеться завтра о 01:00.')
    const early = houseForecast(days, at(15, 0), false, [one], undefined, at(16, 30))
    expect(early.lead).toBe('Зараз світла немає — обіцяють повернути о 16:30.')
    expect(early.days[0].outages.map((o) => o.title)).toEqual(['Без світла 14:00–16:30', 'Без світла 21:30–01:00'])
    const late = houseForecast(days, at(15, 0), false, [one], undefined, at(19, 15))
    expect(late.days[0].outages.map((o) => o.title)).toEqual(['Без світла 14:00–19:15', 'Без світла 21:30–01:00'])
    expect(late.needs.map((n) => n.when)).toEqual(['зараз — до 19:15', 'сьогодні 21:30–01:00', 'завтра 08:00–11:30'])
  })

  test('a promised return in a day not published yet is still known; with light now, or the schedule’s, it says nothing', () => {
    const f = houseForecast({ '2026-12-08': calm['2026-12-08'] }, at(19, 0), false, [one], undefined, at(2, 10, 9))
    expect(f.lead).toBe('Зараз світла немає — обіцяють повернути завтра о 02:10.')
    expect(f.verdict).not.toBeNull()
    expect(f.chain[1]).toMatchObject({ when: 'завтра о 02:10', icon: 'on' })
    expect(houseForecast(days, at(11, 50), true, [one], undefined, at(13, 0))).toEqual(houseForecast(days, at(11, 50), true, [one]))
    expect(houseForecast(days, at(11, 50), null, [one], undefined, at(13, 0))).toEqual(houseForecast(days, at(11, 50), null, [one]))
    // Nothing is published: nothing is drawn either.
    expect(houseForecast({}, at(19, 0), false, [one], undefined, at(22, 0)).lead).toBe('')
  })

  test('the whole house: the charge adds up over the stations, the one that runs out is named', () => {
    const f = houseForecast(days, at(11, 50), true, [one, { ...low, name: 'Кухня' }])
    expect(f.days[0].hours[14].soc).toBe(64) // 88 % and 40 % of the same capacity
    expect(f.verdict?.text).toMatch(/^близько 16:05 Кухня розрядиться до 10 % і вимкне розетки/)
    // A name is not declined: «станції «Кухня»», not «на Кухня».
    expect(f.verdict?.text).toMatch(/тримайте навантаження станції «Кухня» до \d+ W\.$/)
    expect(f.needs.find((n) => !n.ok)?.tip).toMatch(/тримайте навантаження станції «Кухня» до \d+ W/)
  })

  test('several stations: a row that falls short gives the numbers of the station that does, not the house sum', () => {
    const f = houseForecast(days, at(11, 50), true, [one, { ...low, name: 'Кухня' }])
    // The house would have enough in sum (88 % and 40 %); the kitchen alone does not: its own need and charge.
    expect(f.needs[0]).toMatchObject({
      from: at(14, 0),
      to: at(18, 0),
      when: 'сьогодні 14:00–18:00',
      need: 68,
      will: 40,
      ok: false,
      tip: 'зарядіть станцію «Кухня» до 68 % до 14:00 або тримайте навантаження станції «Кухня» до 100 W',
    })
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

  test('folded, every station switched off: the charge now is the one last seen, and says when', () => {
    const seen = { ...one, seenAt: at(11, 40) }
    const f = houseForecast(days, at(11, 50), null, [seen])
    expect(f.seenAt).toBe(at(11, 40))
    expect(f.chain[0]).toEqual({ icon: 'on', when: 'зараз', text: 'за графіком світло є · 62 % о 11:40', warn: false })
    expect(houseForecast(days, at(11, 50), null, [{ ...one, seenAt: at(11, 40, 7) }]).chain[0].text).toBe('за графіком світло є · 62 % вчора о 11:40')
    expect(houseForecast(days, at(11, 50), true, [one, seen]).seenAt).toBeNull() // one on line: its charge is now
  })

  test('folded, with less known: off the schedule, no station, tomorrow not published', () => {
    expect(houseForecast(days, at(11, 50), false, [one]).chain[0].when).toBe('зараз') // when it went is not known
    const none = houseForecast(days, at(11, 50), null, []).chain
    expect(none.map((s) => s.text)).toEqual(['за графіком світло є', 'світло зникне на 4 год', 'світло повернеться'])
    const alone = houseForecast({ '2026-12-08': days['2026-12-08'] }, at(19, 0), true, [one]).chain
    expect(alone.slice(1).map((s) => [s.when, s.text.replace(/ · .*/, '')])).toEqual([['о 21:30', 'світло зникне'], ['завтра', 'графік ще не вийшов']])
  })

  test('advises the same load as «Потоки енергії», which counts from the station’s own time left', () => {
    // The outage now, until 18:00, at every charge from 11 to 95 % and 420 W + 45 W: the same watts in both cards.
    for (let soc = 11; soc <= 95; soc++) {
      const tip = houseForecast(days, at(15, 0), false, [{ ...one, soc, loadW: 420 }]).needs[0].tip
      const left = Math.round(((soc / 100) * 2048 * 60) / 465)
      const r = runwayOf(status({ soc, floor: 10, outTotal: 420, minutesLeft: left }), at(15, 0))
      const vs = vsPowerReturn(r.kind === 'discharging' ? r.minutesLeft : 0, 420, at(15, 0), new Date(at(18, 0)), 45)
      const said = Number(tip.match(/до (\d+) W/)?.[1] ?? 0)
      // The station gives whole minutes, so a load on the edge of a ten may fall to the next one.
      if (tip) expect(Math.abs(said - Math.max(0, vs.maxLoadW)), `${soc} %`).toBeLessThanOrEqual(10)
      expect(vs.reaches, `${soc} %`).toBe(!tip)
    }
  })

  test('each outage ahead: the charge it needs at its start, what there will be, and the load that would last', () => {
    expect(houseForecast(days, at(11, 50), true, [one]).needs).toEqual([
      { from: at(14, 0), to: at(18, 0), when: 'сьогодні 14:00–18:00', now: false, span: 'сьогодні 14:00–18:00', need: 29, will: 88, ok: true, tip: '' },
      { from: at(21, 30), to: at(1, 0, 9), when: 'сьогодні 21:30–01:00', now: false, span: 'сьогодні 21:30–01:00', need: 27, will: 100, ok: true, tip: '' },
      { from: at(8, 0, 9), to: at(11, 30, 9), when: 'завтра 08:00–11:30', now: false, span: 'завтра 08:00–11:30', need: 27, will: 100, ok: true, tip: '' },
    ])
    // Ahead: charge it to what it needs by then, or keep the load down; in the one now only the load is left.
    expect(houseForecast(days, at(11, 50), true, [low]).needs[0]).toMatchObject({ from: at(14, 0), to: at(18, 0), when: 'сьогодні 14:00–18:00', now: false, need: 68, will: 40, ok: false, tip: 'зарядіть до 68 % до 14:00 або тримайте до 100 W' })
    expect(houseForecast(days, at(15, 0), false, [low]).needs[0]).toMatchObject({ from: at(15, 0), to: at(18, 0), when: 'зараз — до 18:00', now: true, span: 'зараз до 18:00', ok: false, tip: 'тримайте навантаження до 90 W' })
    expect(houseForecast(days, at(11, 50), null, []).needs).toEqual([]) // nothing to count from
  })

  test('what to charge by: the next outage while there is power now; none in an outage or with none ahead', () => {
    expect(houseForecast(days, at(11, 50), true, [one]).chargeBy).toBe(at(14, 0))
    expect(houseForecast(days, at(11, 50), null, []).chargeBy).toBe(at(14, 0)) // no station on line: by the schedule
    expect(houseForecast(days, at(15, 0), false, [one]).chargeBy).toBeNull()
    expect(houseForecast(days, at(11, 50), false, [one]).chargeBy).toBeNull() // off the schedule: no grid to charge from
    expect(houseForecast({ '2026-12-08': cells() }, at(11, 50), true, [one]).chargeBy).toBeNull()
  })
})

describe('chargePlan', () => {
  const STEPS = [300, 500, 700, 900, 1100]
  const at300 = decodeSettings(regsFrom({ 13: 1, 66: 100, 67: 1000 })) // 300 W, limits 10 % and 100 %
  const station = (s: unknown, history: Point[] = [], settings = at300, steps: number[] | null = STEPS) =>
    ({
      status: ref(s), settings: ref(settings), state: ref(s ? 'connected' : 'idle'), live: ref(!!s), history: ref(history), deviceName: ref('POWER-0084'),
      driver: { id: 'plan-test', model: 'FOSSiBOT F2400', capacityWh: 2048, chargeSteps: steps ?? undefined },
    }) as unknown as Station
  const pt = (t: number, soc: number) => ({ t, soc, inW: 0, outW: 0, grid: false })
  const steps = [
    { w: '300 W · як у станції', soc: '≈73 %', set: true, full: false },
    { w: '500 W', soc: '≈93 %', set: false, full: false },
    { w: '700 W', soc: '100 % о 13:49', set: false, full: true }, // the faster ones only fill it sooner; from 85 % at ~450 W
  ]

  test('by each grid charge power: the charge at the outage, or when it is full', () => {
    // 130 min to 14:00 from 41 %: 300 W gives 0,24 % a minute.
    expect(chargePlan(station(status({ soc: 41, outTotal: 50 })), at(11, 50), at(14, 0), false)).toEqual({ who: 'станцію', by: 'о 14:00', steps, note: 'Потужність зарядки міняється в станції або в BrightEMS.' })
    const two = chargePlan(station(status({ soc: 41 })), at(11, 50), at(14, 0), true)!
    expect(two.who).toBe('FOSSiBOT F2400')
    const at90 = decodeSettings(regsFrom({ 13: 5, 66: 100, 67: 900 }))
    expect(chargePlan(station(status({ soc: 41 }), [], at90), at(11, 50), at(14, 0), false)!.steps.map((s) => s.soc)).toEqual(['≈73 %', '90 % о 13:52', '90 % о 13:21', '90 % о 13:04', '90 % о 12:53']) // on to its own 1100 W
    expect(chargePlan(station(status({ soc: 41 })), at(20, 0), at(8, 0, 9), false)!.by).toBe('завтра о 08:00')
  })

  test('a station switched off: from its charge as the site last saw it, and said so', () => {
    expect(chargePlan(station(null, [pt(at(8, 0), 60), pt(at(9, 12), 41.3)]), at(11, 50), at(14, 0), false)).toMatchObject({
      steps: [steps[0], steps[1], { ...steps[2], soc: '100 % о 13:48' }], // from 41,3 %
      note: 'Зараз 41 % — так сайт бачив станцію сьогодні о 09:12. Потужність зарядки міняється в станції або в BrightEMS.',
    })
    expect(chargePlan(station(null, [pt(at(22, 10, 7), 41)]), at(11, 50), at(14, 0), false)!.note).toMatch(/^Зараз 41 % — так сайт бачив станцію вчора о 22:10\./)
  })

  test('nothing to plan: powers not known for the model, the charge never seen, already at the charge limit', () => {
    expect(chargePlan(station(status({ soc: 41 }), [], at300, null), at(11, 50), at(14, 0), false)).toBeNull()
    expect(chargePlan(station(null), at(11, 50), at(14, 0), false)).toBeNull()
    expect(chargePlan(station(status({ soc: 100 })), at(11, 50), at(14, 0), false)).toBeNull()
  })

  test('the station’s own power is never cut off: the row goes on to it when a slower one already fills it', () => {
    const at1100 = decodeSettings(regsFrom({ 13: 5, 66: 100, 67: 1000 }))
    expect(chargePlan(station(status({ soc: 41 }), [], at1100), at(11, 50), at(14, 0), false)!.steps.map((s) => [s.w, s.soc])).toEqual([
      ['300 W', '≈73 %'],
      ['500 W', '≈93 %'],
      ['700 W', '100 % о 13:49'],
      ['900 W', '100 % о 13:32'],
      ['1100 W · як у станції', '100 % о 13:21'],
    ])
  })

  test('from 85 % up it charges at ~450 W whatever the power set (the live F2400, CSV of 2026-12-11)', () => {
    const at900 = decodeSettings(regsFrom({ 13: 4, 66: 100, 67: 1000 }))
    // 5 min from 84 %: a linear 900 W would give ≈88 %, the taper ≈86 %.
    expect(chargePlan(station(status({ soc: 84 }), [], at900), at(13, 55), at(14, 0), false)!.steps.map((s) => s.soc)).toEqual(['≈85 %', '≈86 %', '≈86 %', '≈86 %', '≈86 %'])
    // The forecast too: 82 % at 11:50 with 900 W is ≈87 % at 12:00, not ≈89 %.
    const fast = { ...one, soc: 82, chargeRate: ((900 / 2048) * 100) / 60 }
    expect(houseForecast(days, at(11, 50), true, [fast]).days[0].hours[12].soc).toBe(87)
  })

  test('charging now: what it takes from the grid and when it is full by its own count, not «якщо поставити»', () => {
    const charging = (minutesToFull: number) => station(status({ soc: 41, gridHz: 50, acIn: 1080, minutesToFull }))
    expect(chargePlan(charging(70), at(11, 50), at(14, 0), false)).toMatchObject({
      steps: [],
      charging: 'Станція заряджається: бере ~1080 W — 100 % о 13:00, до відключення о 14:00 встигне.',
    })
    expect(chargePlan(charging(140), at(11, 50), at(14, 0), false)!.charging).toBe('Станція заряджається: бере ~1080 W — до відключення о 14:00 набере ≈96 %.')
    expect(chargePlan(charging(70), at(11, 50), at(14, 0), true)!.charging).toMatch(/^FOSSiBOT F2400 заряджається:/)
    expect(chargePlan(station(status({ soc: 41 })), at(11, 50), at(14, 0), false)!.charging).toBeUndefined() // not charging: the row
  })
})

describe('batteryOf', () => {
  const settings = decodeSettings(regsFrom({ 13: 5, 66: 100, 67: 1000 })) // 1100 W, limits 10 % and 100 %
  const station = (s: unknown, state = 'connected', history: Point[] = []) =>
    ({
      status: ref(s), settings: ref(settings), state: ref(state), live: ref(state === 'connected'), history: ref(history), deviceName: ref('POWER-0084'),
      driver: { id: 'batt-test', model: 'FOSSiBOT F2400', capacityWh: 2048, acOn: () => true },
    }) as unknown as Station

  test('charging at the station’s own pace while it charges; at the set grid power otherwise', () => {
    const charging = status({ soc: 62, gridHz: 50, acIn: 500, inTotal: 500, outTotal: 50, minutesToFull: 190 })
    expect(batteryOf(station(charging), at(11, 50), days)).toMatchObject({ soc: 62, chargeRate: 0.2, loadW: 50, chargeLimit: 100, dischargeLimit: 10, plugged: true })
    const onBattery = status({ soc: 80, outTotal: 50, minutesLeft: 1640 })
    expect(batteryOf(station(onBattery), at(11, 50), days)).toMatchObject({ ownW: 10 })
    // Both over the minutes of the time left: together they are what the battery gives, whatever the load does now.
    expect(batteryOf(station({ ...onBattery, outTotal: 35, outSmoothed: 50 }), at(11, 50), days)).toMatchObject({ loadW: 50, ownW: 10 })
    expect(batteryOf(station(onBattery, 'reconnecting'), at(11, 50), days)).toBeNull()
  })

  test('a station live from the cloud counts from its reading now, not from the last seen', () => {
    const onBattery = status({ soc: 80, outTotal: 50, minutesLeft: 1640 })
    const cloud = { ...station(onBattery, 'idle'), live: ref(true) } as unknown as Station
    expect(batteryOf(cloud, at(11, 50), days)).toMatchObject({ soc: 80, loadW: 50 })
    expect(batteryOf(station(onBattery, 'idle'), at(11, 50), days)).toBeNull()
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

  test('a station switched off: its charge as the site last saw it, kept — switched off, it does not drain', () => {
    // Seen last at 19:12 with 60 %, the grid by the schedule then but not seen: out of the socket.
    const seen = { t: at(19, 12), soc: 60, inW: 0, outW: 0, grid: false }
    const off = batteryOf(station(null, 'idle', [seen]), at(20, 0), days)
    expect(off).toMatchObject({ soc: 60, loadW: 0, ownW: 0, seenAt: at(19, 12), plugged: false, chargeRate: 0, chargeLimit: 100, dischargeLimit: 10 })
    expect(batteryOf(station(null, 'idle', []), at(20, 0), days)).toBeNull() // never seen
    expect(batteryOf(station(status({ soc: 80, outTotal: 50, minutesLeft: 1640 })), at(11, 50), days)!.seenAt).toBeUndefined() // on line: now
  })

  test('every station switched off: the charge stays through the outage, and no «вистачить» for a station that feeds nothing', () => {
    const off: Battery = { ...one, loadW: 0, ownW: 0, chargeRate: 0, plugged: false, seenAt: at(11, 40) }
    const f = houseForecast(days, at(11, 50), null, [off])
    expect(f.verdict).toBeNull()
    expect(f.days[0].hours.filter((h) => h.t > at(11, 50)).every((h) => h.soc === 62)).toBe(true)
    expect(houseForecast(days, at(11, 50), true, [one, off]).verdict).not.toBeNull() // one on line: for it
  })

  test('a station switched off between outages is switched on in the next ones: it takes what it took in the last', () => {
    // Off since 11:40 with 62 %, out of the socket; 95 W over the last outage the site recorded.
    const off: Battery = { ...one, loadW: 0, ownW: 0, chargeRate: 0, plugged: false, seenAt: at(11, 40), outageW: 95 }
    const f = houseForecast(days, at(11, 50), null, [off])
    expect(f.days[0].hours.slice(12, 19).map((h) => h.soc)).toEqual([62, 62, 62, 57, 53, 48, 43]) // kept until 14:00, then it feeds the house
    expect(f.verdict?.text).toBe('о 14:00 у станції буде близько 62 %, а коли світло повернеться о 18:00 — близько 43 %.')
    expect(f.needs.map((n) => [n.need, n.will, n.ok])).toEqual([[29, 62, true], [27, 43, true], [27, 27, true]])
    // In an outage now it feeds nothing — it is off; the next ones as above.
    expect(houseForecast(days, at(15, 0), false, [off]).days[0].hours[17].soc).toBe(62)
  })

  test('what a station switched off took over the last outage of half an hour or more; null when none was recorded', () => {
    // 17:00–18:00 without the grid, the battery losing 95 W (0,077 % a minute of 2048 Wh), then power; seen last at 19:12.
    const pts: Point[] = Array.from({ length: 61 }, (_, i) => ({ t: at(17, 0) + i * 60_000, soc: 70 - i * 0.0773, inW: 0, outW: 50, grid: i === 60 }))
    pts.push({ t: at(19, 12), soc: 67, inW: 0, outW: 0, grid: false })
    const off = batteryOf(station(null, 'idle', pts), at(20, 0), days)!
    expect(off.outageW).toBeGreaterThan(90)
    expect(off.outageW).toBeLessThan(100)
    expect(batteryOf(station(null, 'idle', [pts.at(-1)!]), at(20, 0), days)!.outageW).toBeNull()
  })
})
