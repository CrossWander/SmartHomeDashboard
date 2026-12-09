import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { capacityLog, capacityTile, dropCapacity, recordCapacity } from './capacity'

let saved: Record<string, string>
beforeEach(() => {
  saved = {}
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => saved[k] ?? null,
    setItem: (k: string, v: string) => (saved[k] = v),
    removeItem: (k: string) => delete saved[k],
  })
})
afterEach(() => vi.unstubAllGlobals())

const at = (d: number, h = 12) => new Date(2026, 11, d, h).getTime()

test('a value a day per station, the day’s latest; the rated capacity kept with it', () => {
  recordCapacity('A', at(9, 10), 38.9, 40)
  recordCapacity('A', at(9, 18), 38.8, 40) // the same day: replaced
  recordCapacity('A', at(20), 38.6, null) // the settings not read yet: the rated one stays
  recordCapacity('B', at(9), 20, 25)
  expect(capacityLog('A')).toEqual({ rated: 40, days: [{ day: '2026-12-09', ah: 38.8 }, { day: '2026-12-20', ah: 38.6 }] })
  expect(capacityLog('B').days).toEqual([{ day: '2026-12-09', ah: 20 }])
  dropCapacity('A')
  expect(capacityLog('A')).toEqual({ rated: null, days: [] })
})

test('the same value again is not written', () => {
  recordCapacity('A', at(9, 10), 38.8, 40)
  const set = vi.spyOn(localStorage, 'setItem')
  recordCapacity('A', at(9, 11), 38.8, 40)
  expect(set).not.toHaveBeenCalled()
})

test('the tile: now, its share of the rated capacity, and the first day if it was different', () => {
  expect(capacityTile({ rated: 40, days: [{ day: '2026-12-09', ah: 38.8 }] })).toEqual({ v: '38,8 А·год', n: '97 % паспортної · записується з 9 грудня' })
  expect(capacityTile({ rated: 40, days: [{ day: '2026-12-09', ah: 39 }, { day: '2027-03-01', ah: 38.4 }] })).toEqual({
    v: '38,4 А·год',
    n: '96 % паспортної · 9 грудня було 39',
  })
  expect(capacityTile({ rated: null, days: [{ day: '2026-12-09', ah: 38.8 }] })).toEqual({ v: '38,8 А·год', n: 'записується з 9 грудня' })
  expect(capacityTile({ rated: 40, days: [] })).toBeNull()
})

test('a broken store reads as empty', () => {
  saved['smd-battery-capacity:A'] = '{"rated":"x","days":[1]}'
  expect(capacityLog('A')).toEqual({ rated: null, days: [] })
})
