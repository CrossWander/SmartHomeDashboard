import { afterEach, describe, expect, test, vi } from 'vitest'
import { returnClock, returnIsScheduled, returnMoment, setReturnClock } from './powerReturn'
import { dayRuns, mergeDays, nextChanges, nextOutage, onHours, parseSchedule, scheduledReturn, useSchedule, validQueue } from './schedule'

const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
/** The aggregator's cells for a day: "1" power, "2" none, one char per half hour. */
const row = (s: string) => Object.fromEntries([...s].map((c, i) => [hhmm(i * 30), Number(c)]))
const bools = (s: string) => [...s].map((c) => c === '1')
// Queue 14.1 of ДнЕМ on 2026-12-08, as the aggregator had it: off 04:00–10:30, 13:00–19:30, 22:00–24:00.
const TODAY = '111111112222222222222111112222222222222111112222'
const ALL_ON = '1'.repeat(48)
const json = (days: Record<string, string>, queue = '14.1') => ({
  date_today: '2026-12-08',
  regions: [
    { cpu: 'kiivska-oblast', schedule: { [queue]: { '2026-12-08': row(ALL_ON) } } },
    { cpu: 'dnipro-dnem', schedule: { [queue]: Object.fromEntries(Object.entries(days).map(([d, s]) => [d, row(s)])) } },
  ],
})
const at = (h: number, m: number, day = 8) => new Date(2026, 11, day, h, m).getTime()

describe('parseSchedule', () => {
  test('the queue of Dnipro (ДнЕМ), half hour by half hour, power = true', () => {
    expect(parseSchedule(json({ '2026-12-08': TODAY }), '14.1')).toEqual({ '2026-12-08': bools(TODAY) })
  })
  test('a day with a mark it does not know is left out; an unknown queue or a broken file gives nothing', () => {
    expect(parseSchedule(json({ '2026-12-08': TODAY, '2026-12-09': '3' + ALL_ON.slice(1) }), '14.1')).toEqual({ '2026-12-08': bools(TODAY) })
    expect(parseSchedule(json({ '2026-12-08': TODAY }), '3.1')).toEqual({})
    expect(parseSchedule(null, '14.1')).toEqual({})
    expect(parseSchedule({ regions: 'x' }, '14.1')).toEqual({})
  })
})

describe('scheduledReturn', () => {
  const days = { '2026-12-08': bools(TODAY) }
  test('in an outage by the schedule: the first half hour with power', () => {
    expect(scheduledReturn(days, at(14, 10))).toEqual(new Date(at(19, 30)))
    expect(scheduledReturn(days, at(4, 0))).toEqual(new Date(at(10, 30)))
  })
  test('none when the schedule says there is power now: the outage is off schedule', () => {
    expect(scheduledReturn(days, at(12, 0))).toBeNull()
  })
  test('across midnight once tomorrow is published; none while it is not', () => {
    expect(scheduledReturn(days, at(22, 30))).toBeNull()
    expect(scheduledReturn({ ...days, '2026-12-09': bools(ALL_ON) }, at(22, 30))).toEqual(new Date(at(0, 0, 9)))
    expect(scheduledReturn({ ...days, '2026-12-09': bools('22222222' + '1'.repeat(40)) }, at(22, 30))).toEqual(new Date(at(4, 0, 9)))
  })
  test('none without today’s schedule', () => {
    expect(scheduledReturn({}, at(14, 10))).toBeNull()
  })
})

describe('the day as runs, for the strip', () => {
  test('equal half hours merge; the run with now is cut in two, what is before it is past', () => {
    const cells = bools(TODAY)
    expect(dayRuns(cells).map((r) => [r.from, r.to, r.on])).toEqual([
      [0, 240, true], [240, 630, false], [630, 780, true], [780, 1170, false], [1170, 1320, true], [1320, 1440, false],
    ])
    expect(dayRuns(cells, 35).map((r) => [r.from, r.to, r.on, r.past])).toEqual([
      [0, 240, true, true], [240, 630, false, true], [630, 780, true, true], [780, 1050, false, true],
      [1050, 1170, false, false], [1170, 1320, true, false], [1320, 1440, false, false],
    ])
  })
  test('hours with power', () => {
    expect(onHours(bools(TODAY))).toBe(9)
  })
})

describe('nextChanges', () => {
  const days = { '2026-12-08': bools(TODAY) }
  test('from now: when it changes, to what, and until when', () => {
    expect(nextChanges(days, at(17, 51))).toEqual([
      { at: new Date(at(19, 30)), on: true, until: new Date(at(22, 0)) },
      { at: new Date(at(22, 0)), on: false, until: null }, // tomorrow not published: the end is not known
    ])
  })
  test('across midnight once tomorrow is published; no more than asked', () => {
    const two = { ...days, '2026-12-09': bools(ALL_ON) }
    expect(nextChanges(two, at(17, 51))[1]).toEqual({ at: new Date(at(22, 0)), on: false, until: new Date(at(0, 0, 9)) })
    expect(nextChanges(days, at(1, 0), 1)).toEqual([{ at: new Date(at(4, 0)), on: false, until: new Date(at(10, 30)) }])
  })
  test('nothing without today', () => {
    expect(nextChanges({}, at(17, 51))).toEqual([])
  })
  test('the start of the next planned outage; in one, the one after it', () => {
    expect(nextOutage(days, at(12, 0))).toEqual(new Date(at(13, 0)))
    expect(nextOutage(days, at(14, 10))).toEqual(new Date(at(22, 0)))
    expect(nextOutage(days, at(22, 30))).toBeNull()
  })
})

describe('mergeDays', () => {
  test('the fresh file wins; days before yesterday are dropped', () => {
    const cached = { '2026-12-06': bools(ALL_ON), '2026-12-07': bools(ALL_ON), '2026-12-08': bools(ALL_ON) }
    expect(mergeDays(cached, { '2026-12-08': bools(TODAY) }, at(12, 0))).toEqual({ '2026-12-07': bools(ALL_ON), '2026-12-08': bools(TODAY) })
  })
})

describe('validQueue', () => {
  test('«14.1», with a comma or spaces too; anything else is no queue', () => {
    expect(validQueue('14.1')).toBe('14.1')
    expect(validQueue(' 14,1 ')).toBe('14.1')
    expect(validQueue('141')).toBeNull()
    expect(validQueue('')).toBeNull()
  })
})

describe('the power-return time', () => {
  const mem = new Map<string, string>()
  afterEach(() => {
    mem.clear()
    useSchedule().days.value = {}
    vi.unstubAllGlobals()
  })

  test('comes from the schedule while nothing is typed; a typed time wins', () => {
    vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v) })
    useSchedule().days.value = { '2026-12-08': bools(TODAY) }
    expect(returnMoment(at(14, 10))).toEqual(new Date(at(19, 30)))
    expect(returnClock(at(14, 10))).toBe('19:30')
    expect(returnIsScheduled(at(14, 10))).toBe(true)
    setReturnClock('18:00', at(14, 10))
    expect(returnMoment(at(14, 10))).toEqual(new Date(at(18, 0)))
    expect(returnIsScheduled(at(14, 10))).toBe(false)
    setReturnClock('', at(14, 10)) // cleared: back to the schedule
    expect(returnClock(at(14, 10))).toBe('19:30')
  })
})
