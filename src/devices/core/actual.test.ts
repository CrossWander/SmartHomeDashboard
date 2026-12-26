import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { actualDay, factWeek, loadFactDays, recordFactDays } from './actual'
import type { Point } from './history'

const M = 60_000
const D = new Date(2026, 11, 8).getTime()
const at = (h: number, m = 0) => new Date(2026, 11, 8, h, m).getTime()
const NOW = at(20, 35)
// 17.1 on 2026-12-08: without power 01:00–04:30, 10:00–16:30, from 19:00 (minutes of the day).
const SCHED = [[60, 270], [600, 990], [1140, 1440]]
const scheduled = (t: number) => !SCHED.some(([a, b]) => (t - D) / M >= a && (t - D) / M < b)

/** A station's minutes from midnight until now: the grid off in the given minutes, nothing recorded in the closed ones. */
function day(off: number[][], closed: number[][] = []) {
  const points: Point[] = []
  let soc = 80
  for (let t = D; t + M <= NOW; t += M) {
    const m = (t - D) / M
    const dark = off.some(([a, b]) => m >= a && m < b)
    soc = dark ? soc - 0.05 : Math.min(100, soc + 0.05) // the charge falls without the grid: a gap then is bridged
    if (!closed.some(([a, b]) => m >= a && m < b)) points.push({ t, soc: Math.round(soc * 10) / 10, inW: 0, outW: 50, grid: !dark })
  }
  return points
}
const OFF = [[67, 281], [612, 1018], [1144, 1440]] // 01:07–04:41, 10:12–16:58, from 19:04

describe('actualDay', () => {
  test('what the station saw against the schedule: the outages, the minutes off it and on during it', () => {
    const f = actualDay([day(OFF, [[720, 840]])], D, NOW, scheduled)!
    expect(f.segments).toEqual([
      { from: D, to: at(1, 7), kind: 'on' },
      { from: at(1, 7), to: at(4, 41), kind: 'off' },
      { from: at(4, 41), to: at(10, 12), kind: 'on' },
      { from: at(10, 12), to: at(12, 0), kind: 'off' },
      { from: at(12, 0), to: at(14, 0), kind: 'unseen' }, // the site was closed; off on both sides, so counted off
      { from: at(14, 0), to: at(16, 58), kind: 'off' },
      { from: at(16, 58), to: at(19, 4), kind: 'on' },
      { from: at(19, 4), to: NOW, kind: 'off' },
    ])
    expect(f.since).toBe(at(19, 4))
    expect(f.text).toBe('Фактично світла не було: 01:07–04:41, 10:12–16:58, з 19:04 — 11 год 51 хв. Поза графіком — 39 хв, а під час графіка світло ще було 23 хв.')
    expect(f.short).toBe('Сьогодні без світла 11 год 51 хв — на 16 хв більше, ніж за графіком.')
    expect(f.minutes).toEqual({ off: 711, plan: 695, unknown: 0, outside: 39 })
  })

  test('the site opened late: what it does not know is said, and the total is a minimum', () => {
    const f = actualDay([day(OFF, [[0, 1080]])], D, NOW, scheduled)!
    expect(f.segments[0]).toEqual({ from: D, to: at(18, 0), kind: 'unseen' })
    expect(f.text).toBe('Фактично світла не було: з 19:04 — 1 год 31 хв. Під час графіка світло ще було 4 хв. Про 18 год даних немає — сайт був закритий або станція не на зв’язку.')
    expect(f.short).toBe('Сьогодні без світла щонайменше 1 год 31 хв — ще 18 год без даних.')
  })

  test('one reading a minute (the station shared): a minute skipped between two readings counts as seen', () => {
    const drifted = day(OFF).filter((p) => ((p.t - D) / M) % 3 !== 1) // every third minute without a reading
    const f = actualDay([drifted], D, NOW, scheduled)!
    expect(f.segments.filter((x) => x.kind === 'unseen')).toEqual([])
    expect(f.minutes.unknown).toBe(0)
    expect(f.segments.map((x) => x.kind)).toEqual(['on', 'off', 'on', 'off', 'on', 'off'])
  })

  test('one reading a minute: a minute is recorded only when the next reading comes, so the newest is up to 3 min old and still seen', () => {
    const f = actualDay([day(OFF)], D, NOW + M + 20_000, scheduled)! // newest minute 20:34, now 20:36:20
    expect(f.segments.filter((x) => x.kind === 'unseen')).toEqual([])
  })

  test('the house has power while any station sees the grid; too little recorded today: nothing to compare', () => {
    const f = actualDay([day([[600, 700]]), day([])], D, NOW, scheduled)!
    expect(f.segments).toEqual([{ from: D, to: NOW, kind: 'on' }])
    expect(f.since).toBeNull()
    expect(f.text).toBe('Фактично світло сьогодні не зникало. Під час графіка світло ще було 11 год 35 хв.')
    expect(f.short).toBe('Сьогодні світло не зникало, хоча за графіком мало не бути 11 год 35 хв.')
    expect(actualDay([day([], [[0, 1225]])], D, NOW, scheduled)).toBeNull() // 10 minutes
  })
})

describe('the week against the schedule', () => {
  let saved: Record<string, string>
  beforeEach(() => {
    saved = {}
    vi.stubGlobal('localStorage', { getItem: (k: string) => saved[k] ?? null, setItem: (k: string, v: string) => (saved[k] = v) })
  })
  afterEach(() => vi.unstubAllGlobals())

  test('today and yesterday are kept while their schedule is known: the schedule of earlier days is not', () => {
    const only8 = (t: number) => (t >= D && t < D + 1440 * M ? scheduled(t) : null)
    recordFactDays([day(OFF, [[720, 840]])], only8, NOW)
    expect(loadFactDays()).toEqual({ '2026-12-08': { off: 711, plan: 695, unknown: 0, outside: 39 } })
    recordFactDays([day(OFF, [[720, 840]])], () => null, NOW) // the schedule gone: what was kept stays
    expect(loadFactDays()).toEqual({ '2026-12-08': { off: 711, plan: 695, unknown: 0, outside: 39 } })
  })

  test('a row a day of the last seven, the newest first, and the week in a line', () => {
    const days = {
      '2026-12-08': { off: 711, plan: 695, unknown: 0, outside: 39 },
      '2026-12-07': { off: 230, plan: 240, unknown: 660, outside: 0 },
      '2026-12-05': { off: 240, plan: 242, unknown: 0 }, // kept before the minutes off the schedule were
      '2026-12-01': { off: 600, plan: 0, unknown: 0 }, // past the week
    }
    expect(factWeek(days, NOW)).toEqual({
      rows: [
        { key: '2026-12-08', day: 'сьогодні', today: true, plan: '11 год 35 хв', fact: '11 год 51 хв', diff: '+16 хв', unknown: '', outside: 'поза графіком 39 хв' },
        { key: '2026-12-07', day: 'вчора', today: false, plan: '4 год', fact: '3 год 50 хв', diff: '−10 хв', unknown: 'без даних 11 год', outside: '' },
        { key: '2026-12-05', day: 'сб 5', today: false, plan: '4 год 2 хв', fact: '4 год', diff: 'як за графіком', unknown: '', outside: '' },
      ],
      line: 'За тиждень: за графіком 19 год 37 хв, фактично 19 год 41 хв — як за графіком; поза графіком 39 хв; про 11 год даних немає.',
    })
    expect(factWeek({ '2026-12-08': days['2026-12-08'], '2026-12-07': { off: 300, plan: 240, unknown: 0 } }, NOW).line).toBe(
      'За тиждень: за графіком 15 год 35 хв, фактично 16 год 51 хв — на 1 год 16 хв довше; поза графіком 39 хв.',
    )
  })
})
