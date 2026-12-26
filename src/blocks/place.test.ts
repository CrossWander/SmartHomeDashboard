import { describe, expect, test } from 'vitest'
import type { Placed, Width } from './layout'
import { freeze, moveTo, narrow, pack, putNew, rowsFor, sizeTo, stack, stepTo, trim, type Need, type Rect } from './place'

type Row = [block: string, x: number, width: number, top?: number, h?: number]
const L = (...rows: Row[]): Placed[] => rows.map(([block, x, width, top, h]) => ({ block, width: width as Width, x, ...(top && { top }), ...(h && { h }) }))
const L0 = (...rows: [string, number][]): Placed[] => rows.map(([block, width]) => ({ block, width: width as Width }))
const needs = (...rows: number[]): Need[] => rows.map((r) => ({ min: 3, rows: r }))
const out = (list: Placed[]) => list.map((p) => [p.block, p.x, p.width, p.top ?? 0, p.h ?? 0].join(' ')).join(' | ')
const at = (r: Rect[]) => r.map((b) => [b.x, b.y, b.w, b.h])

// «Огляд» in short: the hero and the devices at the left, the schedule and the battery at the right.
const A = L(['now', 0, 8], ['sch', 8, 4], ['dev', 0, 8], ['bat', 8, 4])
const nA = needs(8, 6, 7, 9)

describe('where blocks stand', () => {
  test('each right under the lowest of those before it in its columns, its empty rows between', () => {
    expect(at(stack(A, nA))).toEqual([[0, 0, 8, 8], [8, 0, 4, 6], [0, 8, 8, 7], [8, 6, 4, 9]])
    expect(at(stack(L(['a', 0, 4, 2], ['b', 0, 12, 3]), needs(4, 1)))).toEqual([[0, 2, 4, 4], [0, 9, 12, 1]])
  })
  test('never lower than its content, higher when set so', () => {
    expect(stack(L(['a', 0, 4, 0, 9], ['b', 4, 4, 0, 2]), needs(4, 5)).map((r) => r.h)).toEqual([9, 5])
  })
  test('the other skin’s wider card steps left and pushes; what is saved stays', () => {
    const list = L(['a', 0, 8], ['b', 9, 3])
    expect(at(stack(list, [{ min: 3, rows: 5 }, { min: 6, rows: 4 }]))).toEqual([[0, 0, 8, 5], [6, 5, 6, 4]])
    expect(out(list)).toBe('a 0 8 0 0 | b 9 3 0 0')
    // Another block is changed in that skin: b keeps the column it has in the first one.
    const next = moveTo(list, [{ min: 3, rows: 5 }, { min: 6, rows: 4 }], 0, 0, 12)
    expect(next.find((p) => p.block === 'b')!.x).toBe(9)
  })
  test('an empty block is as if not there, its empty rows neither', () => {
    expect(at(stack(L(['a', 0, 12], ['no', 0, 12, 5], ['c', 0, 12, 1]), needs(4, 0, 4)))[2]).toEqual([0, 5, 12, 4])
  })
  test('a folded block keeps the height it was set to and does not take it', () => {
    const list = L(['a', 0, 12, 0, 14])
    expect(stack(list, [{ min: 3, rows: 2, folded: true }])[0].h).toBe(2)
    expect(trim(list, [{ min: 3, rows: 20, folded: true }])).toEqual(list)
  })
  test('rows for a height: the gap goes with them', () => {
    expect([1, 24, 25, 304].map((px) => rowsFor(px, 16))).toEqual([1, 1, 2, 8])
    expect(rowsFor(109, 16, 4)).toBe(32)
  })
})

describe('a list without places', () => {
  test('pack: the first free place from the top, from the left', () => {
    expect(pack([8, 4, 4, 8, 4, 8, 4], [109, 60, 60, 70, 90, 100, 60], 12).map((r) => [r.x, r.y])).toEqual([[0, 0], [8, 0], [8, 60], [0, 109], [8, 120], [0, 179], [8, 210]])
    expect(pack([1, 2, 1], [5, 3, 4], 2).map((r) => [r.x, r.y])).toEqual([[0, 0], [0, 5], [1, 0]])
  })
  test('freeze: the columns and heights it was drawn at; an empty block goes under the one before it and takes no column', () => {
    expect(out(freeze(L0(['att', 6], ['now', 6], ['c', 12]), pack([6, 6, 12], [0, 50, 30], 12), [0, 6, 4]))).toBe('att 0 6 0 0 | now 0 6 0 6 | c 0 12 0 4')
  })
  test('freeze: a folded block, given no rows, gets no height', () => {
    expect(out(freeze(L0(['a', 12], ['b', 12]), pack([12, 12], [30, 20], 12), [3, 0]))).toBe('a 0 12 0 3 | b 0 12 0 0')
  })
  test('freeze changes the order only where the picture would not come out without it', () => {
    // c went up into the hole beside a, over b that is before it in the list and shares its columns.
    const seen = pack([8, 12, 4], [6, 4, 5], 12)
    expect(out(freeze(L0(['a', 8], ['b', 12], ['c', 4]), seen, [6, 4, 5]))).toBe('a 0 8 0 6 | c 8 4 0 5 | b 0 12 0 4')
    expect(freeze(L0(['a', 4], ['b', 4], ['c', 4]), pack([4, 4, 4], [9, 2, 5], 12), [9, 2, 5]).map((p) => p.block)).toEqual(['a', 'b', 'c'])
  })
  test('trim drops a height the content reaches', () => {
    expect(out(trim(L(['a', 0, 4, 0, 6], ['b', 4, 4, 0, 7]), needs(6, 6)))).toBe('a 0 4 0 0 | b 4 4 0 7')
  })
})

describe('moving', () => {
  test('over the upper half of a block — in its place, over the lower half — under it, over nothing — right there', () => {
    expect(out(moveTo(A, nA, 3, 2, 9))).toBe('now 0 8 0 0 | sch 8 4 0 0 | bat 2 4 0 0 | dev 0 8 0 0')
    expect(out(moveTo(A, nA, 3, 0, 5))).toBe('now 0 8 0 0 | sch 8 4 0 0 | bat 0 4 0 0 | dev 0 8 0 0')
    expect(out(moveTo(A, nA, 3, 0, 3))).toBe('bat 0 4 0 0 | now 0 8 0 0 | sch 8 4 0 0 | dev 0 8 0 0')
    expect(out(moveTo(A, nA, 1, 8, 20))).toBe('now 0 8 0 0 | dev 0 8 0 0 | bat 8 4 0 0 | sch 8 4 11 0')
  })
  test('dropped where it stood changes nothing', () => {
    const list = L(['a', 0, 4, 2], ['b', 0, 4, 3], ['c', 4, 8])
    expect(moveTo(list, needs(4, 4, 4), 0, 0, 2)).toBe(list)
    expect(moveTo(A, nA, 2, 0, 7)).toBe(A) // over the lower half of «now»: under it, where it is
  })
  test('the place it left closes up, the empty rows left on purpose stay', () => {
    expect(out(moveTo(L(['a', 0, 4], ['b', 0, 4], ['c', 0, 4, 3]), needs(4, 5, 4), 1, 6, 0))).toBe('a 0 4 0 0 | b 6 4 0 0 | c 0 4 3 0')
  })
  test('it stays inside the twelve columns', () => {
    expect(moveTo(A, nA, 3, 11, 30).find((p) => p.block === 'bat')!.x).toBe(8)
    expect(moveTo(A, nA, 3, -4, 30).find((p) => p.block === 'bat')!.x).toBe(0)
  })
  test('a phone’s order of blocks side by side outlives a change elsewhere', () => {
    const list = L(['sch', 8, 4], ['now', 0, 8], ['dev', 0, 8], ['bat', 8, 4])
    expect(moveTo(list, needs(6, 8, 7, 9), 3, 8, 30).map((p) => p.block)).toEqual(['sch', 'now', 'dev', 'bat'])
  })
})

describe('a step by the arrows', () => {
  test('a cell; one that would change nothing goes on past the neighbour', () => {
    expect(out(stepTo(A, nA, 2, 0, -1))).toBe('dev 0 8 0 0 | now 0 8 0 0 | sch 8 4 0 0 | bat 8 4 0 0')
    expect(stepTo(A, nA, 3, -1, 0).find((p) => p.block === 'bat')!.x).toBe(7)
    expect(out(stepTo(A, nA, 0, 0, 1))).toBe('sch 8 4 0 0 | dev 0 8 0 0 | bat 8 4 0 0 | now 0 8 0 0')
    expect(out(stepTo(A, nA, 3, 0, 1))).toBe('now 0 8 0 0 | sch 8 4 0 0 | bat 8 4 1 0 | dev 0 8 0 0')
  })
  test('up is never down: across two columns of blocks too', () => {
    const list = L(['now', 0, 8], ['sch', 8, 4], ['bat', 8, 4], ['scn', 7, 4], ['dev', 0, 8])
    const need = needs(12, 6, 11, 7, 7)
    expect(stack(list, need)[3].y).toBe(17)
    const up = stepTo(list, need, 3, 0, -1)
    expect(out(up)).toBe('now 0 8 0 0 | sch 8 4 0 0 | scn 7 4 0 0 | bat 8 4 0 0 | dev 0 8 0 0')
    expect(stack(up, needs(12, 6, 7, 11, 7))[2].y).toBe(12)
  })
  test('at the edge the list stays the same', () => {
    expect(stepTo(A, nA, 0, -1, 0)).toBe(A)
    expect(stepTo(A, nA, 0, 0, -1)).toBe(A)
    expect(stepTo(A, nA, 1, 1, 0)).toBe(A)
    const low = L(['a', 0, 4, 60])
    expect(stepTo(low, needs(4), 0, 0, 1)).toBe(low)
  })
  test('carried far below everything, it leaves no more empty rows than are kept', () => {
    expect(out(moveTo(A, nA, 3, 8, 200))).toBe('now 0 8 0 0 | sch 8 4 0 0 | dev 0 8 0 0 | bat 8 4 60 0')
  })
})

describe('a new block', () => {
  const list = L(['a', 0, 8], ['b', 0, 12])
  const n = needs(6, 4)
  const put = (rows: number, from: number, to = list, need = n) => putNew(to, need, L0(['new', 4])[0], { min: 3, rows }, from)
  test('stands in the first place free from the row in view, the others stay', () => {
    expect(out(put(3, 0))).toBe('a 0 8 0 0 | new 8 4 0 0 | b 0 12 0 0')
    expect(out(put(6, 0))).toBe('a 0 8 0 0 | new 8 4 0 0 | b 0 12 0 0')
    expect(out(put(2, 3))).toBe('a 0 8 0 0 | new 8 4 3 0 | b 0 12 0 0')
    expect(at(stack(put(2, 3), needs(6, 2, 4)))).toEqual([[0, 0, 8, 6], [8, 3, 4, 2], [0, 6, 12, 4]])
  })
  test('where it does not fit — at the end', () => {
    expect(out(put(7, 0))).toBe('a 0 8 0 0 | b 0 12 0 0 | new 0 4 0 0')
    expect(out(put(3, 6))).toBe('a 0 8 0 0 | b 0 12 0 0 | new 0 4 0 0')
  })
  test('in the empty rows left above a block it takes from them', () => {
    expect(out(put(3, 0, L(['low', 0, 12, 9]), needs(4)))).toBe('new 0 4 0 0 | low 0 12 6 0')
  })
  test('a free place below the window is not taken: it may be left empty on purpose', () => {
    const holed = L(['a', 0, 12], ['b', 0, 8], ['c', 0, 12])
    const into = (to: number) => out(putNew(holed, needs(10, 5, 4), L0(['new', 4])[0], { min: 3, rows: 3 }, 0, to))
    expect(into(12)).toBe('a 0 12 0 0 | b 0 8 0 0 | new 8 4 0 0 | c 0 12 0 0')
    expect(into(10)).toBe('a 0 12 0 0 | b 0 8 0 0 | c 0 12 0 0 | new 0 4 0 0')
  })
  test('at the end — right under the last one of its columns, with no empty rows of its own', () => {
    const uneven = L(['a', 0, 8], ['b', 8, 4])
    expect(out(putNew(uneven, needs(6, 10), L0(['new', 4])[0], { min: 3, rows: 3 }, 0, 5))).toBe('a 0 8 0 0 | b 8 4 0 0 | new 0 4 0 0')
  })
  test('on an empty page — at its head', () => {
    expect(out(put(3, 5, [], []))).toBe('new 0 4 0 0')
  })
  test('no narrower than its card, with what else it is', () => {
    expect(putNew(list, n, { block: 'new', width: 4, size: 'compact' }, { min: 6, rows: 3 }, 0).at(-1)).toEqual({ block: 'new', width: 4, size: 'compact', x: 0 })
  })
})

describe('sizing', () => {
  test('it stays where it is; a neighbour it runs into goes under it, those under it follow', () => {
    expect(out(sizeTo(A, nA, 0, { x: 0, w: 12, h: 8 }))).toBe('now 0 12 0 0 | sch 8 4 0 0 | dev 0 8 0 0 | bat 8 4 0 0')
    expect(out(sizeTo(A, nA, 0, { x: 0, w: 5, h: 10 }))).toBe('now 0 5 0 10 | sch 8 4 0 0 | dev 0 8 0 0 | bat 8 4 0 0')
  })
  test('an empty place beside is eaten, not pushed', () => {
    expect(out(sizeTo(L(['a', 0, 6], ['c', 6, 6, 5]), needs(4, 4), 0, { x: 0, w: 9, h: 4 }))).toBe('a 0 9 0 0 | c 6 6 1 0')
  })
  test('one far below in the new columns does not jump over what is between', () => {
    const list = L(['a', 0, 6], ['wide', 0, 12, 2], ['z', 6, 6])
    expect(out(sizeTo(list, needs(4, 3, 4), 0, { x: 0, w: 12, h: 4 }))).toBe('a 0 12 0 0 | wide 0 12 2 0 | z 6 6 0 0')
  })
  test('drawn wider than saved (the other skin): what is not changed on screen is not rewritten', () => {
    const list = L(['a', 0, 9], ['d', 9, 3])
    const n: Need[] = [{ min: 3, rows: 5 }, { min: 6, rows: 4 }] // d is drawn at x 6, 6 wide, under a
    expect(out(sizeTo(list, n, 1, { h: 7 }))).toBe('a 0 9 0 0 | d 9 3 0 7')
    expect(out(sizeTo(list, n, 1, { x: 6, w: 6, h: 4 }))).toBe('a 0 9 0 0 | d 6 6 0 0') // asked for
    expect(out(moveTo(list, n, 1, 6, 0))).toBe('d 9 3 0 0 | a 0 9 0 0')
    expect(out(moveTo(list, n, 1, 5, 5))).toBe('a 0 9 0 0 | d 5 3 0 0')
  })
  test('never more empty rows above a block than are read back', () => {
    expect(out(sizeTo(L(['a', 8, 4], ['b', 8, 4], ['c', 0, 12]), needs(40, 40, 5), 2, { x: 0, w: 8, h: 5 }))).toBe('a 8 4 0 0 | b 8 4 0 0 | c 0 8 60 0')
  })
  test('no lower than the content, no narrower than the card holds', () => {
    expect(out(sizeTo(L(['a', 0, 6]), [{ min: 4, rows: 5 }], 0, { x: 0, w: 1, h: 2 }))).toBe('a 0 4 0 0')
  })
})

test('a width set on two columns changes the twelfths no more than it has to', () => {
  expect([narrow(3, 3, true), narrow(4, 8, true)]).toEqual([6, 8]) // both columns
  expect([narrow(9, 3, false), narrow(6, 4, false)]).toEqual([4, 4]) // one
  expect([narrow(9, 3, true), narrow(3, 3, false)]).toEqual([9, 3]) // as it was
  expect(narrow(8, 6, false)).toBe(8) // a card that one column cannot hold
})

test('random moves and sizes: no overlap, the sized one stays and nobody above it moves', () => {
  let seed = 11
  const R = (k: number) => ((seed = (seed * 48271) % 2147483647), seed % k)
  type D = Placed & { k: number }
  for (let t = 0; t < 2000; t++) {
    const need = Array.from({ length: 3 + R(7) }, (): Need => ({ min: 3 + R(4), rows: 1 + R(10) }))
    const N = (l: D[]) => l.map((p) => need[p.k])
    const by = (l: D[]) => new Map(stack(l, N(l)).map((r, i) => [l[i].k, r]))
    let list: D[] = need.map((_, k) => {
      const w = 3 + R(10)
      return { block: `b${k}`, k, width: w as Width, x: R(13 - w), ...(R(3) === 0 && { top: 1 + R(6) }), ...(R(3) === 0 && { h: 1 + R(14) }) }
    })
    for (let u = 0; u < 4; u++) {
      const i = R(list.length)
      const [k, was] = [list[i].k, by(list)]
      const own = was.get(k)!
      let next: D[]
      if (R(3) === 0) {
        const by = R(2) ? 1 : -1
        next = stepTo(list, N(list), i, 0, by)
        if (next !== list) expect((by * (stack(next, N(next))[next.findIndex((p) => p.k === k)].y - own.y)) > 0, `step ${t}.${u}`).toBe(true)
      } else if (R(2)) next = moveTo(list, N(list), i, R(12), R(40))
      else {
        const w = 3 + R(10)
        if (own.x + Math.max(w, need[k].min) > 12) continue
        const h = R(20)
        next = sizeTo(list, N(list), i, { x: own.x, w, h })
        const now = by(next)
        expect([now.get(k)!.x, now.get(k)!.y, now.get(k)!.h]).toEqual([own.x, own.y, Math.max(h, need[k].rows)])
        for (const [j, r] of was) if (j !== k && r.y + r.h <= own.y) expect(now.get(j)!.y).toBe(r.y)
      }
      const rs = [...by(next).values()]
      const hit = rs.some((a, m) => rs.some((b, n) => n > m && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h))
      expect(hit, `round ${t}.${u}`).toBe(false)
      expect(next.map((p) => p.k).sort()).toEqual(list.map((p) => p.k).sort())
      list = next
    }
  }
})
