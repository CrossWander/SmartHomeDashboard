import { describe, expect, test, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { decodeSettings } from '../fossibot/protocol'
import { regsFrom, status } from '../fossibot/fixtures'
import type { Point } from './history'
import {
  BUILTIN, checkCondition, sinceOf, describeCondition, gridSince, lastOutage, litSince, messageOf, ruleState, rulesFromPrefs, runActions, stepRules, trackGrid, trackIdle,
  type Condition, type Ctx, type Rule,
} from './scenarios'
import { telegram } from './telegram'

const MIN = 60_000
const now = new Date(2026, 10, 30, 12, 30).getTime()
const settings = decodeSettings(regsFrom({ 66: 100, 67: 1000 })) // limits 10 % and 100 %
const ctx = (over: Partial<Ctx> = {}): Ctx => ({
  now, status: status({ soc: 64, outTotal: 300, minutesLeft: 200, gridHz: 0 }), settings, state: 'connected',
  lastUpdate: now, gridOffSince: now - 134 * MIN, gridOnSince: null, returnAt: null, queue: '', nextOutage: null, planned: null, acOutW: null, socketsIdleSince: null, ...over,
})
const rule = (over: Partial<Rule> = {}): Rule => ({
  id: 'r1', on: true, when: [{ kind: 'socBelow', pct: 20 }], everyMin: 0, ...over,
})
/** What watchScenarios reads of a station; id is its Bluetooth name. */
const fakeStation = (id: string, soc: number) => ({
  id: ref(id), deviceName: ref(id), driver: { model: 'FOSSiBOT F2400' },
  status: ref(status({ soc, gridHz: 0 })), settings: ref(settings), state: ref('connected'), source: ref('ble'), lastUpdate: ref(now), history: ref([]),
})

describe('checkCondition', () => {
  test('charge below / above: the threshold itself counts ("спрацює на 20 %")', () => {
    expect(checkCondition({ kind: 'socBelow', pct: 20 }, ctx({ status: status({ soc: 20 }) })).ok).toBe(true)
    expect(checkCondition({ kind: 'socBelow', pct: 20 }, ctx({ status: status({ soc: 21 }) })).ok).toBe(false)
    expect(checkCondition({ kind: 'socBelow', pct: 20 }, ctx()).why).toBe('заряд 64 %, спрацює на 20 %')
    expect(checkCondition({ kind: 'socAbove', pct: 90 }, ctx({ status: status({ soc: 95 }) })).ok).toBe(true)
  })

  test('no power for longer than N minutes', () => {
    expect(checkCondition({ kind: 'gridOff', min: 5 }, ctx())).toEqual({ ok: true, why: 'світла немає вже 2 год 14 хв' })
    expect(checkCondition({ kind: 'gridOff', min: 5 }, ctx({ gridOffSince: now - 3 * MIN })).ok).toBe(false)
    expect(checkCondition({ kind: 'gridOff', min: 0 }, ctx({ gridOffSince: null })).ok).toBe(true) // "щойно зникло"
    expect(checkCondition({ kind: 'gridOff', min: 5 }, ctx({ gridOffSince: null })).ok).toBe(null) // how long is unknown: neither true nor false
    expect(checkCondition({ kind: 'gridOff', min: 0 }, ctx({ status: status({ gridHz: 50 }) }))).toEqual({ ok: false, why: 'світло є' })
  })

  test('power back for N minutes', () => {
    const on = ctx({ status: status({ gridHz: 50 }), gridOffSince: null, gridOnSince: now - 3 * MIN })
    expect(checkCondition({ kind: 'gridOn', min: 2 }, on).ok).toBe(true)
    expect(checkCondition({ kind: 'gridOn', min: 5 }, on).ok).toBe(false)
    expect(checkCondition({ kind: 'gridOn', min: 0 }, ctx()).ok).toBe(false)
  })

  test('the station will not last until the scheduled power return', () => {
    const c = { kind: 'shortOfReturn' } as const
    expect(checkCondition(c, ctx()).ok).toBe(false)
    expect(checkCondition(c, ctx()).why).toBe('не вказано, коли дадуть світло')
    expect(checkCondition(c, ctx({ returnAt: new Date(now + 250 * MIN) })).ok).toBe(true)
    expect(checkCondition(c, ctx({ returnAt: new Date(now + 100 * MIN) })).ok).toBe(false)
    // Grid on: the light is already here, whatever the station draws.
    expect(checkCondition(c, ctx({ returnAt: new Date(now + 250 * MIN), status: status({ soc: 64, outTotal: 300, minutesLeft: 200, gridHz: 50 }) }))).toEqual({ ok: false, why: 'світло є' })
  })

  test('a planned outage within N minutes, by the queue’s schedule', () => {
    const c = { kind: 'outageSoon', min: 30 } as const
    expect(checkCondition(c, ctx())).toEqual({ ok: false, why: 'не вказано черги відключень' })
    expect(checkCondition(c, ctx({ queue: '14.1', nextOutage: new Date(now + 20 * MIN) }))).toEqual({ ok: true, why: 'за графіком світло зникне о 12:50' })
    expect(checkCondition(c, ctx({ queue: '14.1', nextOutage: new Date(now + 90 * MIN) }))).toEqual({ ok: false, why: 'наступне відключення за графіком о 14:00' })
    expect(checkCondition(c, ctx({ queue: '14.1', nextOutage: new Date(now + 20 * 60 * MIN) })).why).toBe('наступне відключення за графіком завтра о 08:30')
    expect(checkCondition(c, ctx({ queue: '14.1' }))).toEqual({ ok: false, why: 'відключень за графіком попереду немає' })
  })

  test('sockets on with nothing taken for N minutes', () => {
    const c = { kind: 'socketsIdle', min: 15 } as const
    expect(checkCondition(c, ctx())).toEqual({ ok: false, why: 'розетки вимкнені або не видно, скільки вони беруть' })
    expect(checkCondition(c, ctx({ acOutW: 42 }))).toEqual({ ok: false, why: 'розетки беруть 42 W' })
    expect(checkCondition(c, ctx({ acOutW: 0, socketsIdleSince: now - 20 * MIN }))).toEqual({ ok: true, why: 'розетки нічого не беруть уже 20 хв' })
    expect(checkCondition(c, ctx({ acOutW: 2, socketsIdleSince: now - 5 * MIN }))).toEqual({ ok: false, why: 'розетки нічого не беруть 5 хв, спрацює після 15 хв' })
  })

  test('since when the sockets take nothing: kept while under 5 W, dropped once something takes more or it cannot be told', () => {
    expect(trackIdle(null, 0, now)).toBe(now)
    expect(trackIdle(now - 5 * MIN, 3, now)).toBe(now - 5 * MIN)
    expect(trackIdle(now - 5 * MIN, 42, now)).toBeNull()
    expect(trackIdle(now - 5 * MIN, null, now)).toBeNull()
  })

  test('charged to the limit, and the link lost for N minutes', () => {
    expect(checkCondition({ kind: 'charged' }, ctx({ status: status({ soc: 100 }) })).ok).toBe(true)
    expect(checkCondition({ kind: 'charged' }, ctx()).ok).toBe(false)
    // The limit not read yet (the first minute after opening): cannot be told, not «below 100 %» that then flips to true.
    expect(checkCondition({ kind: 'charged' }, ctx({ status: status({ soc: 80 }), settings: null })).ok).toBeNull()
    expect(checkCondition({ kind: 'linkLost', min: 10 }, ctx({ state: 'reconnecting', lastUpdate: now - 12 * MIN })).ok).toBe(true)
    expect(checkCondition({ kind: 'linkLost', min: 10 }, ctx({ state: 'reconnecting', lastUpdate: now - 5 * MIN })).ok).toBe(false)
    expect(checkCondition({ kind: 'linkLost', min: 10 }, ctx()).why).toBe('станція на зв’язку')
    // Disconnected on purpose: not a lost link.
    expect(checkCondition({ kind: 'linkLost', min: 10 }, ctx({ state: 'idle', lastUpdate: now - 12 * MIN })).ok).toBe(false)
  })

  test('old numbers while the link is down are not judged: the station conditions are unknown', () => {
    const old = ctx({ state: 'reconnecting', lastUpdate: now - 5 * MIN, status: status({ soc: 15, gridHz: 0 }) })
    expect(checkCondition({ kind: 'socBelow', pct: 20 }, old).ok).toBe(null)
    expect(checkCondition({ kind: 'gridOff', min: 0 }, old).ok).toBe(null)
    expect(checkCondition({ kind: 'socBelow', pct: 20 }, ctx({ state: 'idle' }))).toEqual({ ok: null, why: 'станцію не підключено' })
  })

  test('a condition this version does not know, or with an emptied number, never holds and never throws', () => {
    expect(checkCondition({ kind: 'haEntity' } as unknown as Condition, ctx()).ok).toBe(false)
    expect(checkCondition({ kind: 'socAbove', pct: '' } as unknown as Condition, ctx()).ok).toBe(false)
    expect(checkCondition({ kind: 'linkLost', min: '' } as unknown as Condition, ctx({ state: 'reconnecting', lastUpdate: now })).ok).toBe(false)
    expect(describeCondition({ kind: 'haEntity' } as unknown as Condition)).toBe('невідома умова')
    expect(stepRules([rule({ when: [{ kind: 'haEntity' } as unknown as Condition] })], { r1: false }, {}, ctx()).fired).toEqual([])
  })

  test('nothing from the station yet: a charge condition is not true', () => {
    expect(checkCondition({ kind: 'socBelow', pct: 20 }, ctx({ status: null }))).toEqual({ ok: null, why: 'немає даних від станції' })
  })
})

describe('stepRules', () => {
  test('the first check only remembers the state: opening the site never fires', () => {
    const low = ctx({ status: status({ soc: 15 }) })
    const r = stepRules([rule()], {}, {}, low)
    expect(r.fired).toEqual([])
    expect(r.was).toEqual({ r1: true })
  })

  test('fires once when all conditions become true, not on every frame after', () => {
    const first = stepRules([rule()], { r1: false }, {}, ctx({ status: status({ soc: 21 }) }))
    expect(first.fired).toEqual([])
    const second = stepRules([rule()], first.was, {}, ctx({ status: status({ soc: 20 }) }))
    expect(second.fired.map((f) => f.rule.id)).toEqual(['r1'])
    expect(second.firedAt).toEqual({ r1: now })
    const third = stepRules([rule()], second.was, second.firedAt, ctx({ status: status({ soc: 19 }) }))
    expect(third.fired).toEqual([])
  })

  test('"не частіше ніж раз на N хв" holds back a repeat inside the window', () => {
    const r = rule({ everyMin: 30 })
    const again = stepRules([r], { r1: false }, { r1: now - 10 * MIN }, ctx({ status: status({ soc: 15 }) }))
    expect(again.fired).toEqual([])
    const later = stepRules([r], { r1: false }, { r1: now - 40 * MIN }, ctx({ status: status({ soc: 15 }) }))
    expect(later.fired).toHaveLength(1)
  })

  test('an unknown check keeps the last known state: the first known one only sets it, a return to the same never fires', () => {
    const r = rule({ when: [{ kind: 'gridOff', min: 5 }] })
    // Opened during an outage the history has not joined up yet: unknown, then known — no notification.
    const first = stepRules([r], {}, {}, ctx({ gridOffSince: null }))
    expect(first.was).toEqual({})
    expect(stepRules([r], first.was, {}, ctx()).fired).toEqual([])
    // Fired, then the link dropped and came back during the same outage: not again.
    const lost = stepRules([r], { r1: true }, { r1: now - 30 * MIN }, ctx({ state: 'reconnecting' }))
    expect(lost.was).toEqual({ r1: true })
    const back = stepRules([r], lost.was, lost.firedAt, ctx({ gridOffSince: null }))
    expect(stepRules([r], back.was, back.firedAt, ctx()).fired).toEqual([])
  })

  test('a switched-off rule and a rule without conditions never fire', () => {
    const low = ctx({ status: status({ soc: 15 }) })
    expect(stepRules([rule({ on: false })], { r1: false }, {}, low).fired).toEqual([])
    expect(stepRules([rule({ when: [] })], { r1: false }, {}, low).fired).toEqual([])
  })
})

describe('texts', () => {
  test('conditions in words, as on the mockup chips', () => {
    expect(describeCondition({ kind: 'gridOff', min: 5 })).toBe('світла немає 5 хв')
    expect(describeCondition({ kind: 'gridOff', min: 0 })).toBe('зникло світло')
    expect(describeCondition({ kind: 'socBelow', pct: 20 })).toBe('заряд станції нижче 20 %')
    expect(describeCondition({ kind: 'shortOfReturn' })).toBe('станція сяде раніше, ніж дадуть світло')
    expect(describeCondition({ kind: 'outageSoon', min: 30 })).toBe('за 30 хв до відключення за графіком')
    expect(messageOf({ kind: 'outageSoon', min: 30 })).toBe('За 30 хв за графіком зникне світло — перевірте заряд станції')
    expect(describeCondition({ kind: 'socketsIdle', min: 15 })).toBe('розетки нічого не беруть 15 хв')
    expect(messageOf({ kind: 'socketsIdle', min: 15 })).toBe('Розетки ввімкнені, але нічого не беруть — інвертор даремно витрачає заряд. Вимкніть розетки.')
  })

  test('state line: waiting, fired today, switched off', () => {
    expect(ruleState(rule(), null, null, ctx())).toEqual({ text: 'Чекає: заряд 64 %, спрацює на 20 %', tone: 'normal' })
    const firedAt = new Date(2026, 10, 30, 12, 5).getTime()
    // Fired when the conditions came true this time: said in amber.
    expect(ruleState(rule(), firedAt, firedAt, ctx({ status: status({ soc: 15 }) }))).toEqual({ text: 'Спрацював сьогодні о 12:05', tone: 'warn' })
    // True again since 12:20 without firing (opened then, or held back): the old firing is not news.
    expect(ruleState(rule(), firedAt, new Date(2026, 10, 30, 12, 20).getTime(), ctx({ status: status({ soc: 15 }) }))).toEqual({
      text: 'Зараз заряд 15 % — спрацює наступного разу · востаннє сьогодні о 12:05', tone: 'normal',
    })
    expect(ruleState(rule(), firedAt, null, ctx()).text).toBe('Чекає: заряд 64 %, спрацює на 20 % · востаннє сьогодні о 12:05')
    expect(ruleState(rule({ on: false }), null, null, ctx())).toEqual({ text: 'Вимкнено — не спрацює', tone: 'muted' })
    // True already when the site opened: says what holds now, and that it fires on the next change.
    expect(ruleState(rule({ when: [{ kind: 'gridOff', min: 0 }] }), null, now, ctx())).toEqual({
      text: 'Зараз світла немає вже 2 год 14 хв — спрацює наступного разу', tone: 'normal',
    })
  })

  test('a fault of the station: holds while it reports one, the notification names them', () => {
    const faults = ['Розетки перевантажені — вимкніть частину приладів', 'Батарея надто холодна — заряд зупинено']
    expect(checkCondition({ kind: 'fault' }, ctx({ status: status({ soc: 64, faults }) }))).toEqual({ ok: true, why: faults.join('; ') })
    expect(checkCondition({ kind: 'fault' }, ctx())).toEqual({ ok: false, why: 'станція не повідомляє про помилки' })
    expect(describeCondition({ kind: 'fault' })).toBe('станція повідомила про помилку')
    expect(messageOf({ kind: 'fault' }, status({ faults }))).toBe(`Станція повідомляє про помилку: ${faults.join('; ')}`)
    expect(BUILTIN[0]).toEqual({ id: 'fault', on: true, when: [{ kind: 'fault' }], everyMin: 30 }) // on by default, first
  })

  test('the notification says what happened, with the threshold set in the row', () => {
    expect(messageOf({ kind: 'socBelow', pct: 25 })).toBe('Заряд станції нижче 25 %')
    expect(messageOf({ kind: 'gridOff', min: 0 })).toBe('Зникло світло — станція працює від батареї')
    expect(messageOf({ kind: 'linkLost', min: 15 })).toBe('Немає зв’язку зі станцією 15 хв')
  })

  test('«Зникло світло» says whether the schedule had it: off it, till when the light was due; by it, when it comes back', () => {
    const off = { kind: 'gridOff', min: 0 } as const
    const due = new Date(2026, 10, 30, 22, 0)
    expect(messageOf(off, null, null, ctx({ planned: false, nextOutage: due }))).toBe('Зникло світло поза графіком — за графіком світло мало бути до 22:00. Станція працює від батареї')
    expect(messageOf(off, null, null, ctx({ planned: false, nextOutage: new Date(2026, 11, 1, 8, 0) }))).toBe(
      'Зникло світло поза графіком — за графіком світло мало бути до завтра 08:00. Станція працює від батареї',
    )
    expect(messageOf(off, null, null, ctx({ planned: true, returnAt: new Date(2026, 10, 30, 18, 0) }))).toBe('Зникло світло за графіком — повернеться ~18:00. Станція працює від батареї')
    expect(messageOf(off, null, null, ctx({ planned: true }))).toBe('Зникло світло за графіком. Станція працює від батареї')
    expect(messageOf(off, null, null, ctx())).toBe('Зникло світло — станція працює від батареї') // no queue, or the day not published
  })
})

describe('the outage the grid came back from', () => {
  // 3 h 40 min without the grid, 175 W out, the charge 73 → 42 %; the grid back 5 min ago.
  const minute = (t: number, grid: boolean, soc: number): Point => ({ t, soc, inW: 0, outW: grid ? 0 : 175, grid })
  const off = Array.from({ length: 220 }, (_, i) => minute(now - 225 * MIN + i * MIN, false, 73 - (31 * i) / 219))
  const on = Array.from({ length: 5 }, (_, i) => minute(now - 5 * MIN + i * MIN, true, 42))
  const back = ctx({ status: status({ gridHz: 50 }), gridOffSince: null, gridOnSince: now - 5 * MIN })

  test('«Світло повернулося» says how long it was off and what it took', () => {
    const o = lastOutage([...off, ...on], back, 0)
    expect(messageOf({ kind: 'gridOn', min: 2 }, null, o)).toBe('Світло повернулося. Його не було 3 год 40 хв: витрачено 0,64 kWh, заряд 73 → 42 %')
    expect(messageOf({ kind: 'gridOn', min: 2 })).toBe('Світло повернулося')
  })

  test('none when the minute history missed it: a blink after it, the site closed meanwhile, or still off', () => {
    expect(lastOutage([...off, ...on], { ...back, gridOnSince: now - MIN }, 0)).toBeNull() // came back from a blink, not from this
    expect(lastOutage(on, back, 0)).toBeNull()
    expect(lastOutage(off, ctx(), 0)).toBeNull()
  })

  test('the notification sent when the grid comes back carries it', async () => {
    vi.resetModules()
    const sent: string[] = []
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} })
    vi.stubGlobal('navigator', {})
    vi.stubGlobal('Notification', class { static permission = 'granted'; constructor(_: string, o: { body: string }) { sent.push(o.body) } })
    let t = now - 6 * MIN
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => t)
    const { watchScenarios } = await import('./scenarios')
    const st = fakeStation('A', 42)
    st.history.value = [...off, ...on] as never
    watchScenarios(st as never)
    st.status.value = status({ soc: 42, gridHz: 0 })
    await nextTick()
    t = now - 5 * MIN // the grid is back
    for (; t <= now; t += 20_000) {
      st.status.value = status({ soc: 42, gridHz: 50 })
      await nextTick()
    }
    for (let i = 0; i < 5; i++) await Promise.resolve()
    clock.mockRestore()
    vi.unstubAllGlobals()
    expect(sent).toEqual(['Світло повернулося. Його не було 3 год 40 хв: витрачено 0,64 kWh, заряд 73 → 42 %'])
  })
})

describe('sinceOf', () => {
  test('when each rule came true: kept while it holds, dropped when it stops', () => {
    expect(sinceOf({}, { a: true, b: false }, now)).toEqual({ a: now })
    expect(sinceOf({ a: now - 5 * MIN }, { a: true }, now)).toEqual({ a: now - 5 * MIN })
    expect(sinceOf({ a: now - 5 * MIN }, { a: false }, now)).toEqual({})
  })
})

describe('gridSince', () => {
  const pts = (from: number, grid: boolean[]): Point[] => grid.map((g, i) => ({ t: from + i * MIN, soc: 50, inW: 0, outW: 100, grid: g }))

  test('grid off now: since the start of the current outage', () => {
    const h = pts(now - 10 * MIN, [true, true, true, true, false, false, false, false, false, false])
    expect(gridSince(h, now)).toEqual({ off: now - 6 * MIN, on: null })
  })

  test('grid on now: since the end of the last outage', () => {
    const h = pts(now - 10 * MIN, [false, false, false, true, true, true, true, true, true, true])
    expect(gridSince(h, now)).toEqual({ off: null, on: now - 7 * MIN })
  })

  test('a blink the minute history does not keep: the live samples know when the power came back', () => {
    const h = pts(now - 100 * MIN, Array.from({ length: 100 }, (_, i) => i > 5)) // an old outage ended 94 min ago
    let live: ReturnType<typeof trackGrid> | null = null
    for (let t = now - 100_000; t <= now; t += 10_000) live = trackGrid(live, t >= now - 30_000, t) // off, then on again 30 s ago
    expect(gridSince(h, now, live)).toEqual({ off: null, on: now - 30_000 })
    // Only seen on so far: when it came on is not known from the samples, the history says it.
    expect(gridSince(h, now, trackGrid(null, true, now))).toEqual({ off: null, on: now - 94 * MIN })
  })

  test('a gap in the samples (link lost) forgets the live start', () => {
    const live = trackGrid(trackGrid(trackGrid(null, false, now - 10 * MIN), true, now - 9 * MIN), true, now)
    expect(live.since).toBe(null)
  })
})

describe('litSince', () => {
  const day = Array.from({ length: 48 }, (_, i) => !(i / 2 >= 13 && i / 2 < 17)) // no light 13:00–17:00
  const at = (h: number, m = 0) => new Date(2026, 10, 30, h, m).getTime()
  /** The minutes of a day up to 20:00: no grid from a to b. */
  const run = (a: number, b: number): Point[] => Array.from({ length: 1200 }, (_, i) => at(0) + i * MIN).map((t) => ({ t, soc: 50, inW: 0, outW: 100, grid: t < a || t >= b }))
  const since = (a: number, b: number, days: Record<string, boolean[]> = { '2026-11-30': day }) => litSince(run(a, b), days, at(20))

  test('the light is back out of an outage of the schedule: since then, also when it is late or early', () => {
    expect(since(at(13), at(17))).toBe(at(17))
    expect(since(at(13), at(17, 20))).toBe(at(17, 20))
    expect(since(at(13, 10), at(15))).toBe(at(15))
  })
  test('the charger pulled out and put back with light by the schedule: the station did not see the light come back', () => {
    expect(since(at(10), at(10, 40))).toBe(null)
    expect(since(at(10), at(18))).toBe(null) // over the outage: back at 17:00, seen at 18:00
  })
  test('no schedule: it cannot be told', () => expect(since(at(13), at(17), {})).toBe(null))
  test('a few minutes without the grid beside an outage of the schedule are the charger’s: it cannot be told', () => {
    expect(since(at(15), at(15, 5))).toBe(null) // the light never went, though the schedule had none
    expect(since(at(17, 10), at(17, 14))).toBe(null) // moved to another socket after the light came back
  })
  test('the site did not see the light come back, or was away long enough for an outage since: it cannot be told', () => {
    const away = (a: number, b: number) => litSince(run(at(13), at(17)).filter((p) => p.t < a || p.t >= b), { '2026-11-30': day }, at(20))
    expect(away(at(14), at(18, 30))).toBe(null)
    expect(away(at(16, 40), at(17, 5))).toBe(null)
    expect(away(at(18), at(18, 40))).toBe(null)
    expect(away(at(19), at(20))).toBe(null) // not recording now
    expect(away(at(18), at(18, 20))).toBe(at(17)) // a short pause hides no outage of the schedule
  })
})

describe('useScenarios', () => {
  test('always the six notifications: stored switches and thresholds kept, others and broken entries left out', async () => {
    vi.resetModules()
    const low = { id: 'low', name: 'old', on: false, when: [{ kind: 'socBelow', pct: 25 }], then: [], everyMin: 15 }
    const custom = { id: 'r-abc', name: 'x', on: true, when: [{ kind: 'charged' }], then: [], everyMin: 0 }
    const badLink = { id: 'link', on: true, when: [{ kind: 'linkLost', min: '' }], everyMin: 30 }
    const saved: Record<string, string> = { 'smd-scenarios': JSON.stringify([null, { id: 'x', on: true }, low, custom, badLink]) }
    vi.stubGlobal('localStorage', { getItem: (k: string) => saved[k] ?? null, setItem: (k: string, v: string) => (saved[k] = v) })
    const { useScenarios: fresh } = await import('./scenarios')
    const rules = fresh().rules.value
    expect(rules.map((r) => r.id)).toEqual(BUILTIN.map((r) => r.id))
    expect(rules.find((r) => r.id === 'low')).toEqual({ id: 'low', on: false, when: [{ kind: 'socBelow', pct: 25 }], everyMin: 15 })
    expect(rules.find((r) => r.id === 'link')).toMatchObject({ on: true, when: [{ kind: 'linkLost', min: '' }] }) // being typed in: kept as is
    vi.resetModules()
    delete saved['smd-scenarios']
    saved['smd-alerts'] = JSON.stringify({ lowAt: null })
    const { useScenarios: migrated } = await import('./scenarios')
    expect(migrated().rules.value.find((r) => r.id === 'low')!.when[0]).toEqual({ kind: 'socBelow', pct: 20 })
    vi.unstubAllGlobals()
  })

  test('editing one rule does not make another miss its change', async () => {
    vi.resetModules()
    vi.useFakeTimers({ now })
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} })
    const { useScenarios: fresh, watchScenarios } = await import('./scenarios')
    const st = fakeStation('A', 22)
    watchScenarios(st as never)
    const { rules, firedAt } = fresh()
    await nextTick()
    st.status.value = status({ soc: 21, gridHz: 0 }) // seeds: "low" (20 %) is false
    await nextTick()
    rules.value.find((r) => r.id === 'link')!.when = [{ kind: 'linkLost', min: 20 }] // another rule edited
    await nextTick()
    st.status.value = status({ soc: 20, gridHz: 0 })
    await nextTick()
    vi.useRealTimers()
    vi.unstubAllGlobals()
    expect(firedAt.value.A.low).toBe(now)
  })

  test('a station fed from the cloud never fires actions (the one on Bluetooth does)', async () => {
    vi.resetModules()
    vi.useFakeTimers({ now })
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} })
    const { useScenarios: fresh, watchScenarios } = await import('./scenarios')
    const viewer = { ...fakeStation('A', 22), source: ref('cloud') }
    const here = fakeStation('B', 22)
    watchScenarios(viewer as never)
    watchScenarios(here as never)
    for (const soc of [21, 19]) {
      viewer.status.value = status({ soc, gridHz: 0 })
      here.status.value = status({ soc, gridHz: 0 })
      await nextTick()
    }
    const { firedAt } = fresh()
    vi.useRealTimers()
    vi.unstubAllGlobals()
    expect(firedAt.value.A).toBeUndefined()
    expect(firedAt.value.B.low).toBe(now)
  })

  test('each station fires on its own: one station’s notification does not hold back another’s', async () => {
    vi.resetModules()
    vi.useFakeTimers({ now })
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} })
    const { useScenarios: fresh, watchScenarios } = await import('./scenarios')
    const a = fakeStation('A', 21)
    const b = fakeStation('B', 21)
    watchScenarios(a as never)
    watchScenarios(b as never)
    a.status.value = status({ soc: 21, gridHz: 0 })
    b.status.value = status({ soc: 21, gridHz: 0 })
    await nextTick()
    a.status.value = status({ soc: 20, gridHz: 0 })
    await nextTick()
    b.status.value = status({ soc: 20, gridHz: 0 })
    await nextTick()
    const { firedAt } = fresh()
    vi.useRealTimers()
    vi.unstubAllGlobals()
    expect(firedAt.value.A.low).toBe(now)
    expect(firedAt.value.B.low).toBe(now)
  })

  test('a fired rule says «Спрацював» even when the check takes longer than a millisecond', async () => {
    vi.resetModules()
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} })
    let t = now
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => t++) // every look at the clock a millisecond later
    const { useScenarios: fresh, watchScenarios } = await import('./scenarios')
    const st = fakeStation('A', 21)
    watchScenarios(st as never)
    st.status.value = status({ soc: 21, gridHz: 0 })
    await nextTick()
    st.status.value = status({ soc: 20, gridHz: 0 })
    await nextTick()
    const { firedAt, since } = fresh()
    clock.mockRestore()
    vi.unstubAllGlobals()
    expect(since.value.A.low).toBe(firedAt.value.A.low) // the same moment: ruleState shows it fired this time
  })

  test('a notification is titled with the station’s name', async () => {
    vi.resetModules()
    const saved: Record<string, string> = { 'smd-station-names': JSON.stringify({ names: { 'POWER-0084': 'Вітальня' } }) }
    const sent: string[][] = []
    vi.stubGlobal('localStorage', { getItem: (k: string) => saved[k] ?? null, setItem: (k: string, v: string) => (saved[k] = v) })
    vi.stubGlobal('navigator', {})
    vi.stubGlobal('Notification', class { static permission = 'granted'; constructor(t: string, o: { body: string }) { sent.push([t, o.body]) } })
    const { watchScenarios } = await import('./scenarios')
    const st = fakeStation('POWER-0084', 21)
    watchScenarios(st as never)
    st.status.value = status({ soc: 21, gridHz: 0 })
    await nextTick()
    st.status.value = status({ soc: 20, gridHz: 0 })
    await nextTick()
    for (let i = 0; i < 5; i++) await Promise.resolve()
    vi.unstubAllGlobals()
    expect(sent).toEqual([['Вітальня', 'Заряд станції нижче 20 %']])
  })

  test('two windows of the site (the app and a tab) reading the station: one notification, not two', async () => {
    const sent: string[] = []
    let held = false
    // The browser's lock: the first window holds it until it closes, the other waits.
    const locks = { request: (_: string, cb: () => Promise<never>) => (held ? new Promise(() => {}) : ((held = true), cb())) }
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} })
    vi.stubGlobal('navigator', { locks })
    vi.stubGlobal('Notification', class { static permission = 'granted'; constructor(t: string) { sent.push(t) } })
    const windows = []
    for (let i = 0; i < 2; i++) {
      vi.resetModules()
      const { watchScenarios } = await import('./scenarios')
      const st = fakeStation('POWER-0084', 21)
      watchScenarios(st as never)
      windows.push(st)
    }
    for (const st of windows) st.status.value = status({ soc: 21, gridHz: 0 })
    await nextTick()
    for (const st of windows) st.status.value = status({ soc: 20, gridHz: 0 })
    await nextTick()
    for (let i = 0; i < 5; i++) await Promise.resolve()
    vi.unstubAllGlobals()
    expect(sent).toHaveLength(1)
  })

  test('rules changed in another window of the site are taken over here (the one that sends may be this one)', async () => {
    vi.resetModules()
    let onStorage: ((e: { key: string | null; newValue: string | null }) => void) | undefined
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} })
    vi.stubGlobal('addEventListener', (type: string, cb: typeof onStorage) => type === 'storage' && (onStorage = cb))
    const { useScenarios: fresh } = await import('./scenarios')
    const { rules } = fresh()
    const off = rules.value.map((r) => ({ ...r, on: false }))
    onStorage?.({ key: 'smd-scenarios', newValue: JSON.stringify(off) })
    onStorage?.({ key: 'smd-scenarios', newValue: '{broken' }) // ignored
    await nextTick() // the rules' watcher saves them while localStorage is still stubbed
    vi.unstubAllGlobals()
    expect(rules.value.map((r) => r.on)).toEqual(off.map(() => false))
  })

  test('a notification replacing the last one of its rule sounds and pops up again', async () => {
    vi.resetModules()
    const opts: object[] = []
    vi.stubGlobal('navigator', {})
    vi.stubGlobal('Notification', class { static permission = 'granted'; constructor(_: string, o: object) { opts.push(o) } })
    const { notify } = await import('./scenarios')
    await notify('Вітальня', 'Заряд станції нижче 20 %', 'POWER-0084:r1')
    vi.unstubAllGlobals()
    expect(opts).toEqual([expect.objectContaining({ tag: 'POWER-0084:r1', renotify: true })])
  })

  test('a device that never changed the rules stores none: its defaults must not go to the account over another device’s rules', async () => {
    vi.resetModules()
    const saved: Record<string, string> = {}
    vi.stubGlobal('localStorage', { getItem: (k: string) => saved[k] ?? null, setItem: (k: string, v: string) => (saved[k] = v) })
    const { useScenarios: fresh } = await import('./scenarios')
    const { rules } = fresh()
    await nextTick()
    expect(saved['smd-scenarios']).toBeUndefined()
    rules.value[0].on = !rules.value[0].on
    await nextTick()
    vi.unstubAllGlobals()
    expect(JSON.parse(saved['smd-scenarios'])[0].on).toBe(rules.value[0].on)
  })

  test('a stored pause between repeats that is not a number of minutes (a file, the cloud) is the rule’s own, not «no pause»', async () => {
    vi.resetModules()
    const saved: Record<string, string> = { 'smd-scenarios': JSON.stringify([{ id: 'low', on: true, everyMin: '' }, { id: 'fault', on: true, everyMin: -5 }, { id: 'charged', on: true, everyMin: 0 }]) }
    vi.stubGlobal('localStorage', { getItem: (k: string) => saved[k] ?? null, setItem: (k: string, v: string) => (saved[k] = v) })
    const { useScenarios: fresh } = await import('./scenarios')
    const { rules } = fresh()
    vi.unstubAllGlobals()
    expect(['low', 'fault', 'charged'].map((id) => rules.value.find((r) => r.id === id)!.everyMin)).toEqual([30, 30, 0])
  })

  test('rules keep being saved after the page that first opened them is closed', async () => {
    vi.resetModules()
    const saved: Record<string, string> = {}
    vi.stubGlobal('localStorage', { getItem: (k: string) => saved[k] ?? null, setItem: (k: string, v: string) => (saved[k] = v) })
    const { useScenarios: fresh } = await import('./scenarios')
    const page = effectScope()
    const { rules } = page.run(() => fresh())!
    page.stop()
    rules.value[0].on = !rules.value[0].on
    await nextTick()
    vi.unstubAllGlobals()
    expect(JSON.parse(saved['smd-scenarios'])[0].on).toBe(rules.value[0].on)
  })
})

describe('rulesFromPrefs', () => {
  test('the old notification settings become rules with the same thresholds', () => {
    const rules = rulesFromPrefs({ low: true, lowAt: 25, gridLost: false, full: true })
    expect(rules.map((r) => [r.when[0], r.on])).toEqual([
      [{ kind: 'socBelow', pct: 25 }, true],
      [{ kind: 'gridOff', min: 0 }, false],
      [{ kind: 'charged' }, true],
      [{ kind: 'shortOfReturn' }, true],
    ])
    expect(new Set(rules.map((r) => r.id)).size).toBe(4)
  })
})

test('a notification goes on to Telegram too: the station’s name, then the message', async () => {
  const fetch = vi.fn(async () => new Response('{"ok":true}'))
  vi.stubGlobal('fetch', fetch)
  telegram.value = { token: '123456:AAbb', chat: '42', name: 'Павло' }
  try {
    const x = ctx({ status: status({ soc: 18, gridHz: 0 }) })
    await runActions(rule(), 'Кухня', 'POWER-0084', x.status, null, x)
    const sent = Object.fromEntries((fetch.mock.calls[0] as unknown as [string, RequestInit])[1].body as URLSearchParams)
    expect(sent).toEqual({ chat_id: '42', text: `Кухня
${messageOf(rule().when[0], x.status, null, x)}` })
  } finally {
    telegram.value = { token: '', chat: '', name: '' }
    vi.unstubAllGlobals()
  }
})
