// The charge as sixty ticks round a dial: 300° open at the bottom, from the lower left round to the lower right.
export type Tick = { on: boolean; x1: string; y1: string; x2: string; y2: string }
type Dial = { cx: number; cy: number; r: number }
const N = 60

/** The point at a share of the charge (0–1), r from the centre. */
export function dialPoint(share: number, { cx, cy, r }: Dial): { x: number; y: number } {
  const a = ((-240 + 300 * share) * Math.PI) / 180
  return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) }
}

/** r: the outer end of a lit tick; the others are a little shorter. */
export function dialTicks(soc: number, c: Dial): Tick[] {
  return Array.from({ length: N + 1 }, (_, k) => {
    const on = soc > 0 && k / N <= soc / 100
    const [a, b] = (on ? [92, 110] : [96, 108]).map((r) => dialPoint(k / N, { ...c, r: (c.r * r) / 110 }))
    return { on, x1: a.x.toFixed(1), y1: a.y.toFixed(1), x2: b.x.toFixed(1), y2: b.y.toFixed(1) }
  })
}
