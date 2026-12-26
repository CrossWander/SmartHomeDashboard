// Where the blocks of a layout with places stand on the twelve columns, and what a move or a new size does to the others.
// Pure. A block stands right under the lowest of those before it in its columns, its empty rows between: nothing can
// overlap whatever is saved, and a card that got taller pushes those under it.
import type { Placed, Width } from './layout'

/** px: a row together with the gap under it. */
export const ROW = 40
/** Rows: a taller block, or more empty ones above it, is a broken number. */
export const MOST = 60
const COLS = 12
/** In columns and rows. */
export type Rect = { x: number; y: number; w: number; h: number }
/** min: the least width of the card on screen; rows: what its content takes, 0 — it has nothing to say; folded: its height is its own. */
export type Need = { min: number; rows: number; folded?: boolean }

/** Rows for a card this tall, the gap under it counted. */
export const rowsFor = (px: number, gap: number, row = ROW) => Math.max(1, Math.ceil((px + gap) / row))

const crosses = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w
/** The lowest edge of those in r's columns; one of no height counts for nothing. */
const under = (r: Rect, over: Rect[]) => Math.max(0, ...over.filter((o) => o.h && crosses(o, r)).map((o) => o.y + o.h))
function box(p: Placed, n: Need): Rect {
  const w = Math.min(COLS, Math.max(n.min, p.width))
  return { x: Math.min(p.x ?? 0, COLS - w), y: 0, w, h: n.rows && (n.folded ? n.rows : Math.max(n.rows, p.h ?? 0)) }
}

export function stack(list: Placed[], needs: Need[]): Rect[] {
  const done: Rect[] = []
  list.forEach((p, i) => {
    const r = box(p, needs[i])
    done.push({ ...r, y: under(r, done) + (r.h ? (p.top ?? 0) : 0) })
  })
  return done
}

/** A list without places: each in the first place free from the top, from the left, as CSS «dense» puts it. */
export function pack(spans: number[], rows: number[], cols: number): Rect[] {
  const done: Rect[] = []
  spans.forEach((w, i) => {
    const there = done.filter((o) => o.h)
    const free = (r: Rect) => !there.some((o) => crosses(o, r) && o.y < r.y + r.h && r.y < o.y + o.h)
    let at: Rect = { x: 0, y: 0, w, h: rows[i] }
    if (at.h)
      find: for (const y of [0, ...there.map((o) => o.y + o.h)].sort((a, b) => a - b))
        for (let x = 0; x + w <= cols; x++)
          if (free({ ...at, x, y })) {
            at = { ...at, x, y }
            break find
          }
    done.push(at)
  })
  return done
}

/** The list that stacks into these rectangles. Its order is what a phone shows: changed only where the picture needs it. */
function relist<T extends Placed>(list: T[], at: Rect[]): T[] {
  const left = list.map((_, i) => i)
  const taken: Rect[] = []
  const out: T[] = []
  while (left.length) {
    const next = left.findIndex((i) => !left.some((j) => at[j].y < at[i].y && crosses(at[j], at[i])))
    const [i] = left.splice(next, 1)
    const { top: _, ...p } = list[i]
    const over = under(at[i], taken)
    const top = Math.min(MOST, at[i].y - over)
    out.push({ x: at[i].x, ...p, ...(top > 0 && { top }) } as unknown as T) // its own x stays: another skin's card may be narrower
    taken.push({ ...at[i], y: over + top })
  }
  return out
}

/** m, the i-th, stands still; whoever it runs into goes under it and pushes those below; the rest stand where they stood. */
function settle(m: Rect, i: number, was: Rect[], y = (j: number, lowest: number) => Math.max(was[j].y, lowest)): Rect[] {
  const at: Rect[] = []
  const done = [m]
  at[i] = m
  for (const j of was.map((_, j) => j).filter((j) => j !== i).sort((a, b) => was[a].y - was[b].y)) {
    at[j] = { ...was[j], y: was[j].y + was[j].h <= m.y ? was[j].y : y(j, under(was[j], done)) }
    done.push(at[j])
  }
  return at
}

/** Where block i, put down at column x, row y, comes to stand, and the others as they stand without it: those under it close up. */
function landing(list: Placed[], needs: Need[], i: number, x: number, y: number): { own: Rect; m: Rect; others: Rect[] } {
  const own = stack(list, needs)[i]
  const m = { ...own, x: Math.min(Math.max(0, x), COLS - own.w), y: Math.max(0, y) }
  const others = stack(list.filter((_, j) => j !== i), needs.filter((_, j) => j !== i))
  if (m.x === own.x && m.y === own.y) return { own, m, others }
  // Over the lower half of a block it stands under it, over the upper half in its place, over nothing right there.
  const met = others.filter((o) => o.h && crosses(o, m) && o.y <= m.y)
  const upper = met.filter((o) => o.y + o.h / 2 > m.y)
  m.y = Math.max(...met.filter((o) => !upper.includes(o)).map((o) => o.y + o.h), Math.min(m.y, ...upper.map((o) => o.y)))
  m.y = Math.min(m.y, under(m, others.filter((o) => o.y + o.h <= m.y)) + MOST)
  return { own, m, others }
}

/** Block i put down at column x, row y. The same list — it stands where it stood. */
export function moveTo<T extends Placed>(list: T[], needs: Need[], i: number, x: number, y: number): T[] {
  const { own, m, others } = landing(list, needs, i, x, y)
  if (m.x === own.x && m.y === own.y) return list
  const at = settle(m, i, [...others.slice(0, i), m, ...others.slice(i)])
  // In the list it goes where it is read: from the top down, from left to right.
  const order = list.map((_, j) => j).filter((j) => j !== i)
  const k = order.findIndex((j) => at[j].y > m.y || (at[j].y === m.y && at[j].x > m.x))
  order.splice(k < 0 ? order.length : k, 0, i)
  return relist(order.map((j) => (j === i && m.x !== own.x ? { ...list[j], x: m.x } : list[j])), order.map((j) => at[j]))
}

/** A new block, p, put in the first place free that begins in the rows from..to, or else at the end of the left columns; the others stand. */
export function putNew<T extends Placed>(list: T[], needs: Need[], p: T, need: Need, from: number, to = Infinity): T[] {
  const all = [...list, { ...p, x: 0 }]
  const n = [...needs, need]
  const there = stack(list, needs).filter((o) => o.h)
  const low = Math.max(0, ...there.map((o) => o.y + o.h))
  const r = box(p, need)
  for (let y = from; y < Math.min(low, to); y++)
    for (let x = 0; x + r.w <= COLS; x++)
      if (!there.some((o) => crosses(o, { ...r, x }) && o.y < y + r.h && y < o.y + o.h)) return moveTo(all, n, list.length, x, y)
  return moveTo(all, n, list.length, 0, under({ ...r, x: 0 }, there))
}

/** Block i one cell over; where that does not bring it on, further past the neighbour. The same list — there is nowhere to go. */
export function stepTo<T extends Placed>(list: T[], needs: Need[], i: number, dx: number, dy: number): T[] {
  const at = stack(list, needs)
  const own = at[i]
  const low = Math.max(...at.map((r) => r.y + r.h))
  for (let [x, y] = [own.x + dx, own.y + dy]; x >= 0 && x + own.w <= COLS && y >= 0 && y <= low; x += dx, y += dy) {
    const { m } = landing(list, needs, i, x, y)
    if (dx || (m.y - own.y) * dy > 0) return moveTo(list, needs, i, x, y)
  }
  return list
}

/** Block i made h rows high, within its content — by its content; and w columns wide, its left edge at x: with no w both stay as saved. */
export function sizeTo<T extends Placed>(list: T[], needs: Need[], i: number, to: { h: number; x: number; w: number } | { h: number; w?: undefined }): T[] {
  const { h: was_h, ...p } = list[i]
  const h = needs[i].folded ? was_h : to.h > needs[i].rows ? to.h : undefined
  const across = to.w === undefined ? {} : { width: Math.min(COLS, Math.max(needs[i].min, to.w)) as Width, x: to.x }
  const sized = { ...p, ...across, ...(h && { h }) } as unknown as T
  const was = stack(list, needs)
  // Those that stood under it, at once or through others, follow its lower edge with the empty rows they had.
  const tail = [was[i]]
  const at = settle({ ...box(sized, needs[i]), y: was[i].y }, i, was, (j, lowest) => {
    if (!tail.some((o) => o.y < was[j].y && crosses(o, was[j]))) return Math.max(was[j].y, lowest)
    tail.push(was[j])
    return lowest + (list[j].top ?? 0)
  })
  return relist(list.map((q, j) => (j === i ? sized : q)), at)
}

/** The width of a block drawn so wide, of a card no narrower than min, made both of two columns or one: the least change of the twelfths. */
export const narrow = (width: Width, min: number, both: boolean): Width =>
  both === width > 4 || (!both && min > 4) ? width : both ? (Math.max(6, min) as Width) : 4

/**
 * Places for a list that has none, from where it was drawn (`pack`; an empty block took no rows there): the same columns,
 * and h as tall as it was drawn, for `trim` to drop where the content is that tall itself; 0 rows — no h. An empty block
 * goes under the one before it.
 */
export function freeze<T extends Placed>(list: T[], seen: Rect[], rows: number[]): T[] {
  const at: Rect[] = []
  seen.forEach((r, i) => at.push(r.h || !i ? r : { ...r, x: Math.min(at[i - 1].x, COLS - r.w), y: at[i - 1].y + at[i - 1].h }))
  return relist(list.map((p, i) => ({ ...p, ...(seen[i].h && rows[i] && { h: rows[i] }) })), at).map(({ top: _, ...p }) => p as unknown as T)
}

/** Without the heights the content reaches by itself. */
export const trim = <T extends Placed>(list: T[], needs: Need[]): T[] =>
  list.map((p, i) => {
    if (needs[i].folded || !p.h || p.h > needs[i].rows) return p
    const { h: _, ...q } = p
    return q as unknown as T
  })
