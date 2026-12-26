import { expect, test } from 'vitest'
import { add, columnsFor, drawnWidth, layoutOf, move, placed, readLayouts, remove, setOption, setStation, span, type Placed, type Width } from './layout'
import { BLOCKS } from './registry'
import { SKINS } from '../skins/skins'

const TWELFTHS: Width[] = [3, 4, 6, 8, 9, 12]

test('readLayouts forgives broken JSON', () => {
  expect(readLayouts('{')).toEqual({ v: 2 })
  expect(readLayouts(null)).toEqual({ v: 2 })
  expect(readLayouts('{"v":2,"home":"x"}')).toEqual({ v: 2 })
})

test('readLayouts reads its own version as it is and ignores a newer one', () => {
  expect(readLayouts('{"v":2,"home":[{"block":"now","width":8}]}')).toEqual({ v: 2, home: [{ block: 'now', width: 8 }] })
  expect(readLayouts('{"v":3,"home":[{"block":"now","width":8}]}')).toEqual({ v: 2 })
})

test('a layout from before twelfths keeps every block in place at its width', () => {
  const home = [{ block: 'now', width: 4 }, { block: 'outages', width: 2, station: 'POWER-1' }, { block: 'devices', width: 1 }, { block: 'x', width: 3 }]
  expect(readLayouts(JSON.stringify({ v: 1, home, stationDetail: [{ block: 'metrics', width: 3 }] }))).toEqual({
    v: 2,
    home: [{ block: 'now', width: 12 }, { block: 'outages', width: 6, station: 'POWER-1' }, { block: 'devices', width: 3 }, { block: 'x', width: 9 }],
    stationDetail: [{ block: 'metrics', width: 9 }],
  })
  // Something broken in the list is left for layoutOf to judge, not thrown at.
  expect(readLayouts('{"v":1,"home":[null,{"block":"now"},"x"]}')).toEqual({ v: 2, home: [null, { block: 'now' }, 'x'] })
})

test('layoutOf drops unknown blocks and keeps the widths as the user set them', () => {
  const ls = readLayouts(JSON.stringify({ v: 2, home: [{ block: 'x', width: 12 }, { block: 'now', width: 4 }, { width: 6 }, null, { block: 'now' }] }))
  expect(layoutOf(ls, 'home', (b) => b === 'now').map((p) => p.width)).toEqual([4, 12]) // no width at all — the whole row
})

test('what the user picked of a block travels with it, of a later version too', () => {
  const home = [{ block: 'schedule', width: 4, show: 'heatmap', size: 'compact', calm: 'cat' }, { block: 'now', width: 12, show: 7, calm: null }] as unknown as Placed[]
  expect(layoutOf({ v: 2, home }, 'home', () => true)).toEqual([{ block: 'schedule', width: 4, show: 'heatmap', size: 'compact', calm: 'cat' }, { block: 'now', width: 12 }])
})
test('setOption changes one choice of one block and not the input', () => {
  const was: Placed[] = [{ block: 'schedule', width: 4, show: 'heatmap' }, { block: 'schedule', width: 6 }]
  expect(setOption(was, 0, 'size', 'full')).toEqual([{ block: 'schedule', width: 4, show: 'heatmap', size: 'full' }, { block: 'schedule', width: 6 }])
  expect(was[0]).toEqual({ block: 'schedule', width: 4, show: 'heatmap' })
})

test('a choice of a later version stays in the draft while the rest of it changes', () => {
  const home: Placed[] = [{ block: 'schedule', width: 4, show: 'heatmap' }]
  const draft = setOption(layoutOf({ v: 2, home }, 'home', () => true), 0, 'size', 'normal')
  expect(readLayouts(JSON.stringify({ v: 2, home: draft })).home).toEqual([{ block: 'schedule', width: 4, show: 'heatmap', size: 'normal' }])
})

test('drawnWidth: as set, no narrower than the card holds and no wider than the page', () => {
  expect(drawnWidth([6, 8, 9, 12], 4)).toBe(6)
  expect([5, 7, 10, 11].map((w) => drawnWidth([3, 4, 6, 8, 9, 12], w as Width))).toEqual([5, 7, 10, 11])
  expect(drawnWidth([3, 4, 6, 8, 9, 12], 15 as Width)).toBe(12)
})

test('a width saved before any could be set is drawn as it was: the closest of those the card allows', () => {
  const all = [...Object.values(BLOCKS), ...Object.values(SKINS).flatMap((s) => Object.values(s.blocks))].flatMap((b) => (b?.widths ? [b.widths] : []))
  expect(all.length).toBeGreaterThan(20)
  for (const widths of all)
    for (const was of [3, 4, 6, 8, 9, 12] as Width[])
      expect(drawnWidth(widths, was)).toBe(widths.reduce((best, w) => (Math.abs(w - was) < Math.abs(best - was) ? w : best)))
})

test('layoutOf takes the defaults it is given while the screen is not saved', () => {
  const known = () => true
  expect(layoutOf({ v: 2 }, 'home', known, [{ block: 'now', width: 8 }])).toEqual([{ block: 'now', width: 8 }])
  expect(layoutOf({ v: 2, home: [{ block: 'devices', width: 4 }] }, 'home', known, [{ block: 'now', width: 8 }])).toEqual([{ block: 'devices', width: 4 }])
})

test('layoutOf falls back to the defaults', () => {
  expect(layoutOf({ v: 2 }, 'stationDetail', () => true).map((p) => p.block)).toEqual([
    'detailPanel',
    'stationChart',
    'metrics',
    'connection',
    'stationSettings',
    'events',
  ])
})

test('move / setStation / add / remove do not touch the input', () => {
  const a: Placed = { block: 'a', width: 12 }
  const b: Placed = { block: 'b', width: 6 }
  const c: Placed = { block: 'c', width: 3 }
  const list = [a, b, c]
  expect(move(list, 0, 2)).toEqual([b, c, a])
  expect(setStation(list, 0, 'POWER-1')[0]).toEqual({ block: 'a', width: 12, station: 'POWER-1' })
  expect(setStation([{ ...a, station: 'POWER-1' }], 0, undefined)[0]).toEqual({ block: 'a', width: 12 })
  expect(add(list, { block: 'd', width: 12 }).map((p) => p.block)).toEqual(['a', 'b', 'c', 'd'])
  expect(remove(list, 1)).toEqual([a, c])
  expect(list).toEqual([a, b, c])
  expect(b).toEqual({ block: 'b', width: 6 })
})

test('span: twelfths on the widest grid; of two columns a third or a quarter takes one; one column takes all', () => {
  expect(TWELFTHS.map((w) => span(w, 12))).toEqual([3, 4, 6, 8, 9, 12])
  expect(TWELFTHS.map((w) => span(w, 2))).toEqual([1, 1, 2, 2, 2, 2])
  expect(TWELFTHS.map((w) => span(w, 1))).toEqual([1, 1, 1, 1, 1, 1])
})

test('a quarter is never narrower than a 320 px phone: twelve columns only on the widest page', () => {
  expect(columnsFor(1192)).toBe(12) // the page at 1280 and wider
  expect(columnsFor(1100)).toBe(2)
  expect(columnsFor(600)).toBe(2)
  expect(columnsFor(358)).toBe(1)
})

const known = () => true
test('a block’s place and height are read as they are; out of bounds they are as if absent', () => {
  const one = (p: object) => layoutOf({ v: 2, home: [{ block: 'a', width: 5, ...p } as Placed] }, 'home', known)[0]
  expect(one({ x: 3, top: 2, h: 9 })).toEqual({ block: 'a', width: 5, x: 3, top: 2, h: 9 })
  for (const p of [{ x: 12 }, { x: -1 }, { x: 1.5 }, { x: '3' }, { top: -1 }, { top: 61 }, { h: 0 }, { h: 61 }, { h: null }]) expect(one(p)).toEqual({ block: 'a', width: 5 })
})
test('every block of a screen has a place or none has: in a mix the missing ones stand at the first column', () => {
  const list = layoutOf({ v: 2, home: [{ block: 'a', width: 4, x: 3 }, { block: 'b', width: 4, top: 2 }] }, 'home', known)
  expect(list.map((p) => p.x)).toEqual([3, 0])
  expect([placed(list), placed([{ block: 'a', width: 4 }])]).toEqual([true, false])
  expect(layoutOf({ v: 2, home: [{ block: 'a', width: 4 }, { block: 'b', width: 4 }] }, 'home', known)).toEqual([{ block: 'a', width: 4 }, { block: 'b', width: 4 }])
})
test('a block of a later version goes, the others keep their places', () => {
  const home: Placed[] = [{ block: 'a', width: 4, x: 0 }, { block: 'b', width: 4, x: 4, top: 3 }, { block: 'c', width: 4, x: 8, top: 1 }]
  expect(layoutOf({ v: 2, home }, 'home', (b) => b !== 'b')).toEqual([home[0], home[2]])
})
