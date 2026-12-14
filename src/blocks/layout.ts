// What blocks a screen shows, in what order and how wide. Kept as smd-layout: the account and the settings link carry it,
// like the other settings of the house. Pure apart from `layouts`, which reads and writes the key.
import { ref, watch } from 'vue'

export type Width = 1 | 2 | 3 | 4
/** station: the id (Bluetooth name) of the station the block shows; none — the current one. */
export type Placed = { block: string; width: Width; station?: string }
export type Screen = 'home' | 'station' | 'stationDetail'
export type Layouts = { v: 1; home?: Placed[]; station?: Placed[]; stationDetail?: Placed[] }

const SCREENS: Screen[] = ['home', 'station', 'stationDetail']

/** Today's pages: a screen not changed by the user looks as it did before blocks. */
export const DEFAULTS: Record<Screen, Placed[]> = {
  home: [
    { block: 'now', width: 4 },
    { block: 'attention', width: 4 },
    { block: 'schedule', width: 4 },
    { block: 'devices', width: 4 },
  ],
  station: [
    { block: 'flow', width: 4 },
    { block: 'outages', width: 4 },
    { block: 'glossary', width: 4 },
  ],
  stationDetail: [
    { block: 'detailPanel', width: 4 },
    { block: 'stationChart', width: 4 },
    { block: 'metrics', width: 3 },
    { block: 'connection', width: 1 },
    { block: 'stationSettings', width: 1 },
    // ¾ under the table: a quarter here would drop into the hole under the shorter table, leaving ½ empty beside it.
    { block: 'events', width: 3 },
  ],
}

/** Only the shape: broken JSON, another version or a screen that is not a list are dropped. The blocks are checked by layoutOf. */
export function readLayouts(raw: string | null): Layouts {
  try {
    const o = JSON.parse(raw ?? 'null')
    if (!o || o.v !== 1) return { v: 1 }
    const ls: Layouts = { v: 1 }
    for (const s of SCREENS) if (Array.isArray(o[s])) ls[s] = o[s]
    return ls
  } catch {
    return { v: 1 }
  }
}

/** The blocks of a screen that this version of the site knows, each in a width it allows. */
export function layoutOf(ls: Layouts, screen: Screen, known: (block: string) => Width[] | undefined): Placed[] {
  const list = ls[screen] ?? DEFAULTS[screen]
  return list.flatMap((p) => {
    const widths = typeof p?.block === 'string' ? known(p.block) : undefined
    if (!widths?.length) return []
    const want = typeof p.width === 'number' ? p.width : 4
    const width = widths.reduce((best, w) => (Math.abs(w - want) < Math.abs(best - want) ? w : best))
    return [{ block: p.block, width, ...(typeof p.station === 'string' ? { station: p.station } : {}) }]
  })
}

export function move(list: Placed[], from: number, to: number): Placed[] {
  const next = list.slice()
  next.splice(to, 0, ...next.splice(from, 1))
  return next
}
export const setWidth = (list: Placed[], i: number, width: Width): Placed[] => list.map((p, j) => (j === i ? { ...p, width } : p))
export function setStation(list: Placed[], i: number, station?: string): Placed[] {
  return list.map((p, j) => {
    if (j !== i) return p
    const { station: _, ...rest } = p
    return station ? { ...rest, station } : rest
  })
}
export const add = (list: Placed[], p: Placed): Placed[] => [...list, p]
export const remove = (list: Placed[], i: number): Placed[] => list.filter((_, j) => j !== i)

/** Columns a block takes: on a narrower grid a wide one takes them all. */
export const span = (width: Width, cols: 1 | 2 | 4): number => Math.min(width, cols)
/** Columns for a grid this wide: a quarter or a half no narrower than a 320 px phone's page (288 px) gives a card. */
export const columnsFor = (px: number): 1 | 2 | 4 => (px >= 1150 ? 4 : px >= 600 ? 2 : 1)

const KEY = 'smd-layout'
function read(): Layouts {
  try {
    return readLayouts(localStorage.getItem(KEY))
  } catch {
    return { v: 1 }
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
