// What blocks a screen shows, in what order and how wide. Kept as smd-layout: the account and the settings link carry it,
// like the other settings of the house. Pure apart from `layouts`, which reads and writes the key.
import { ref, watch } from 'vue'

/** Twelfths of the page. */
export type Width = 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12
/** What the user picks of a block that can be shown in several ways: how, and how large. The block names the values. */
export type OptionKey = 'show' | 'size'
export type Choice = Partial<Record<OptionKey, string>>
/**
 * station: the id (Bluetooth name) of the station the block shows; none — the current one.
 * The place, on twelve columns alone (place.ts): x — its first column, on every block of a screen or on none; top — empty
 * rows left above it; h — rows it was pulled to, none — as its content. Without them each takes the first place free.
 */
export type Placed = { block: string; width: Width; station?: string; x?: number; top?: number; h?: number } & Choice
export type Screen = 'home' | 'station' | 'stationDetail'
export type Layouts = { v: 2; home?: Placed[]; station?: Placed[]; stationDetail?: Placed[] }

const SCREENS: Screen[] = ['home', 'station', 'stationDetail']

/** Today's pages: a screen not changed by the user looks as it did before blocks. */
export const DEFAULTS: Record<Screen, Placed[]> = {
  home: [
    { block: 'now', width: 12 },
    { block: 'attention', width: 12 },
    { block: 'schedule', width: 12 },
    { block: 'devices', width: 12 },
  ],
  station: [
    { block: 'flow', width: 12 },
    { block: 'outages', width: 12 },
    { block: 'glossary', width: 12 },
  ],
  stationDetail: [
    { block: 'detailPanel', width: 12 },
    { block: 'stationChart', width: 12 },
    { block: 'metrics', width: 9 },
    { block: 'connection', width: 3 },
    { block: 'stationSettings', width: 3 },
    // ¾ under the table: a quarter here would drop into the hole under the shorter table, leaving ½ empty beside it.
    { block: 'events', width: 9 },
  ],
}

/** v: 1 counted the width in quarters, 1 to 4. */
const inTwelfths = (list: Placed[]) => list.map((p) => (typeof p?.width === 'number' ? { ...p, width: (p.width * 3) as Width } : p))

/** Only the shape: broken JSON, a later version or a screen that is not a list are dropped. The blocks are checked by layoutOf. */
export function readLayouts(raw: string | null): Layouts {
  const ls: Layouts = { v: 2 }
  try {
    const o = JSON.parse(raw ?? 'null')
    if (o?.v === 1 || o?.v === 2) for (const s of SCREENS) if (Array.isArray(o[s])) ls[s] = o.v === 1 ? inTwelfths(o[s]) : o[s]
  } catch {
    // broken: every screen by default
  }
  return ls
}

/** Whatever is set, also a value of a later version: what this one can draw is judged when the block is drawn. */
const choiceOf = (p: Placed): Choice => ({ ...(typeof p.show === 'string' && { show: p.show }), ...(typeof p.size === 'string' && { size: p.size }) })
const MOST = 60 // rows: a taller block, or more empty ones above it, is a broken number
const whole = (v: unknown, from: number, to: number): v is number => Number.isInteger(v) && (v as number) >= from && (v as number) <= to
const placeOf = (p: Placed) => ({ ...(whole(p.x, 0, 11) && { x: p.x }), ...(whole(p.top, 1, MOST) && { top: p.top }), ...(whole(p.h, 1, MOST) && { h: p.h }) })
/** Whether the user has put the blocks of a list in their places. */
export const placed = (list: Placed[]): boolean => list.some((p) => p.x !== undefined)
/**
 * The blocks of a screen that can be drawn; defaults: what the screen shows until the user changes it. The widths stay as
 * the user set them: how narrow a card holds is each skin's own, and `nearest` fits it when the block is drawn.
 */
export function layoutOf(ls: Layouts, screen: Screen, known: (block: string) => boolean, defaults: Placed[] = DEFAULTS[screen]): Placed[] {
  const list = (ls[screen] ?? defaults).flatMap((p): Placed[] =>
    typeof p?.block === 'string' && known(p.block)
      ? [{ block: p.block, width: typeof p.width === 'number' ? p.width : 12, ...(typeof p.station === 'string' ? { station: p.station } : {}), ...placeOf(p), ...choiceOf(p) }]
      : [],
  )
  return placed(list) ? list.map((p) => ({ x: 0, ...p })) : list
}
/** Of the widths a card allows, the one closest to the one set. */
export const nearest = (widths: Width[], want: Width): Width => widths.reduce((best, w) => (Math.abs(w - want) < Math.abs(best - want) ? w : best))

export function move(list: Placed[], from: number, to: number): Placed[] {
  const next = list.slice()
  next.splice(to, 0, ...next.splice(from, 1))
  return next
}
export const setWidth = (list: Placed[], i: number, width: Width): Placed[] => list.map((p, j) => (j === i ? { ...p, width } : p))
export const setOption = (list: Placed[], i: number, key: OptionKey, value: string): Placed[] => list.map((p, j) => (j === i ? { ...p, [key]: value } : p))
export function setStation(list: Placed[], i: number, station?: string): Placed[] {
  return list.map((p, j) => {
    if (j !== i) return p
    const { station: _, ...rest } = p
    return station ? { ...rest, station } : rest
  })
}
export const add = (list: Placed[], p: Placed): Placed[] => [...list, p]
export const remove = (list: Placed[], i: number): Placed[] => list.filter((_, j) => j !== i)

export type Columns = 1 | 2 | 12
/** Columns a block takes: its twelfths on the widest grid; of two, a third or a quarter takes one, a wider block both. */
export const span = (width: Width, cols: Columns): number => (cols === 12 ? width : cols === 2 && width > 4 ? 2 : 1)
/** Columns for a grid this wide: a quarter of the twelve or one of two, no narrower than a 320 px phone's page (288 px) gives a card. */
export const columnsFor = (px: number): Columns => (px >= 1150 ? 12 : px >= 600 ? 2 : 1)

const KEY = 'smd-layout'
function read(): Layouts {
  try {
    return readLayouts(localStorage.getItem(KEY))
  } catch {
    return { v: 2 }
  }
}

export const layouts = ref<Layouts>(read())
watch(
  layouts,
  (v) => {
    try {
      localStorage.setItem(KEY, JSON.stringify(v))
    } catch {
      // not kept, but shown now
    }
  },
  { deep: true },
)

/** Keeps a screen's blocks; undefined puts the screen back as it was (the defaults). */
export function saveScreen(screen: Screen, list: Placed[] | undefined) {
  const next = { ...layouts.value }
  if (list) next[screen] = list
  else delete next[screen]
  layouts.value = next
}
