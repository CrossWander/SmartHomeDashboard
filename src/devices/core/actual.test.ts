import { describe, expect, test } from 'vitest'
import { actualDay } from './actual'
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
  })

  test('the site opened late: what it does not know is said, and the total is a minimum', () => {
    const f = actualDay([day(OFF, [[0, 1080]])], D, NOW, scheduled)!
    expect(f.segments[0]).toEqual({ from: D, to: at(18, 0), kind: 'unseen' })
    expect(f.text).toBe('Фактично світла не було: з 19:04 — 1 год 31 хв. Під час графіка світло ще було 4 хв. Про 18 год сайт не знає — він був закритий.')
    expect(f.short).toBe('Сьогодні без світла щонайменше 1 год 31 хв — ще 18 год сайт був закритий.')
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
