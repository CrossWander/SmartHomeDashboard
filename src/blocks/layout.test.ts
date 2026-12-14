import { expect, test } from 'vitest'
import { add, columnsFor, layoutOf, move, readLayouts, remove, setStation, setWidth, span, type Placed } from './layout'

test('readLayouts forgives broken JSON', () => {
  expect(readLayouts('{')).toEqual({ v: 1 })
  expect(readLayouts(null)).toEqual({ v: 1 })
  expect(readLayouts('{"v":1,"home":"x"}')).toEqual({ v: 1 })
})

test('readLayouts ignores a newer version', () => {
  expect(readLayouts('{"v":2,"home":[{"block":"now","width":4}]}')).toEqual({ v: 1 })
})

test('layoutOf drops unknown blocks and snaps widths', () => {
  const known = (b: string) => (b === 'now' ? ([2, 4] as const).slice() : undefined)
  const ls = readLayouts(JSON.stringify({ v: 1, home: [{ block: 'x', width: 4 }, { block: 'now', width: 7 }, { width: 2 }] }))
  expect(layoutOf(ls, 'home', known)).toEqual([{ block: 'now', width: 4 }])
})

test('layoutOf falls back to the defaults', () => {
  expect(layoutOf({ v: 1 }, 'stationDetail', () => [1, 2, 3, 4]).map((p) => p.block)).toEqual([
    'detailPanel',
    'stationChart',
    'metrics',
    'connection',
    'stationSettings',
    'events',
  ])
})

test('move / setWidth / setStation / add / remove do not touch the input', () => {
  const a: Placed = { block: 'a', width: 4 }
  const b: Placed = { block: 'b', width: 2 }
  const c: Placed = { block: 'c', width: 1 }
  const list = [a, b, c]
  expect(move(list, 0, 2)).toEqual([b, c, a])
  expect(setWidth(list, 1, 4)[1]).toEqual({ block: 'b', width: 4 })
  expect(setStation(list, 0, 'POWER-1')[0]).toEqual({ block: 'a', width: 4, station: 'POWER-1' })
  expect(setStation([{ ...a, station: 'POWER-1' }], 0, undefined)[0]).toEqual({ block: 'a', width: 4 })
  expect(add(list, { block: 'd', width: 4 }).map((p) => p.block)).toEqual(['a', 'b', 'c', 'd'])
  expect(remove(list, 1)).toEqual([a, c])
  expect(list).toEqual([a, b, c])
  expect(b).toEqual({ block: 'b', width: 2 })
})

test('span clamps to the columns', () => {
  expect(span(3, 2)).toBe(2)
  expect(span(4, 1)).toBe(1)
  expect(span(1, 4)).toBe(1)
})

test('a quarter is never narrower than a 320 px phone: four columns only on the widest page', () => {
  expect(columnsFor(1192)).toBe(4) // the page at 1280 and wider
  expect(columnsFor(1100)).toBe(2)
  expect(columnsFor(600)).toBe(2)
  expect(columnsFor(358)).toBe(1)
})
