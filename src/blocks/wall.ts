// The wall laid out freely: every block a box in percent of the screen, later ones over earlier ones. Kept as
// smd-wall-layout on this device only: a wall is one screen of one shape. No key — today's wall, as it always was.
import { ref, watch } from 'vue'

/** x, y, w, h: percent of the screen, in steps of 0.5. station: as on a grid, the id of the block's station. */
export type WallPlaced = { block: string; x: number; y: number; w: number; h: number; station?: string }

const step = (n: number) => Math.round(n * 2) / 2
const MIN = 5 // percent: a box no smaller than this can still be grabbed

/** A box on the screen: no smaller than 5 %, no larger than the screen, no part of it outside. */
export function clampBox(b: WallPlaced): WallPlaced {
  const w = Math.min(100, Math.max(MIN, step(b.w)))
  const h = Math.min(100, Math.max(MIN, step(b.h)))
  return { ...b, x: Math.min(100 - w, Math.max(0, step(b.x))), y: Math.min(100 - h, Math.max(0, step(b.y))), w, h }
}

/** A box moved by (dx, dy) percent, or grown by its corner: the corner stops at the screen's edge, the box stays. */
export const moveBox = (b: WallPlaced, dx: number, dy: number, how: 'move' | 'size'): WallPlaced =>
  clampBox(how === 'move' ? { ...b, x: b.x + dx, y: b.y + dy } : { ...b, w: Math.min(b.w + dx, 100 - b.x), h: Math.min(b.h + dy, 100 - b.y) })

/** Where a block with no place of its own lands: the middle of the screen, over the others. */
export const MIDDLE = { x: 30, y: 35, w: 40, h: 30 }

/**
 * The parts of today's wall, measured on the screen, as boxes: the first edit starts from what is seen. A block of
 * `every` that draws nothing now (no reading yet) is not lost: it lands in the middle, to be placed. A wall taller than the
 * screen (a phone, where it scrolls) is squeezed into it whole.
 */
export function seedWall(parts: { block: string; left: number; top: number; width: number; height: number }[], view: { w: number; h: number }, every: string[] = []): WallPlaced[] {
  const pc = (n: number, of: number) => (n / of) * 100
  const tall = Math.max(view.h, ...parts.map((p) => p.top + p.height))
  const seen = parts.map((p) => clampBox({ block: p.block, x: pc(p.left, view.w), y: pc(p.top, tall), w: pc(p.width, view.w), h: pc(p.height, tall) }))
  return [...seen, ...every.filter((id) => !parts.some((p) => p.block === id)).map((block) => ({ block, ...MIDDLE }))]
}

/** The kept layout; no key, broken JSON or not a list — null, today's wall. Blocks this build does not know are left out. */
export function readWall(raw: string | null, known: (id: string) => unknown): WallPlaced[] | null {
  let v: unknown
  try {
    v = JSON.parse(raw ?? '')
  } catch {
    return null
  }
  if (!Array.isArray(v)) return null
  const num = (n: unknown) => typeof n === 'number' && Number.isFinite(n)
  return v
    .filter((p) => p && typeof p.block === 'string' && known(p.block) && num(p.x) && num(p.y) && num(p.w) && num(p.h))
    .map((p) => clampBox({ block: p.block, x: p.x, y: p.y, w: p.w, h: p.h, ...(typeof p.station === 'string' ? { station: p.station } : {}) }))
}

const KEY = 'smd-wall-layout'
/** The kept layout, its shape checked; which blocks this build can draw is the wall's to check (as with a grid). */
export const wallLayout = ref<WallPlaced[] | null>(null)
try {
  wallLayout.value = readWall(localStorage.getItem(KEY), () => true)
} catch {
  // no storage: today's wall
}
watch(
  wallLayout,
  (v) => {
    try {
      if (v) localStorage.setItem(KEY, JSON.stringify(v))
      else localStorage.removeItem(KEY)
    } catch {
      // not kept, but shown now
    }
  },
  { deep: true },
)
