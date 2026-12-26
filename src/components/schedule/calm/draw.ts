// What the pictures of a calm day are drawn with: SVG by hand, a frame at a time, so outside of Vue. In units: the picture
// stands on y 114 with x 170 in its middle, at least 340 wide and 120 high, and goes on to the card's edges from there.

export type Rect = { x: number; y: number; w: number; h: number }
/** What a picture is told each frame (CalmDay). */
export type Stage = {
  /** 0 — the picture, 1 — the chart. */
  T: number
  /** The hour, with its part gone: 15.33. */
  now: number
  /** The box in units. */
  x: number
  y: number
  w: number
  h: number
  /** The foot of the bars. */
  base: number
  /** The chart is opened by hand: nothing has gone out. */
  calm: boolean
  /** Over the bars, to sit on one. */
  room: boolean
  sun: { rise: number; set: number }
  snow: boolean
  garland: boolean
  /** How dark an hour is, 0 to 1: the outages come one hour after another. */
  a(i: number): number
  /** How far a piece has become a bar, each a little later than the one before. */
  m(delay: number): number
  /** Where the bar of an hour stands in the chart; null in a chart without bars. */
  bar(i: number): Rect | null
  put(i: number, r: Rect, opacity: number): void
  /** The bar of an hour grown to m of its height. */
  rise(i: number, m: number): void
}
/** Builds the picture once; what it gives back draws it at t, seconds. id: of the gradients in the svg's defs. */
export type Scene = (g: SVGGElement, id: string) => (c: Stage, t: number) => void

export const H24 = [...Array(24).keys()]
export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}
export const at = (x: number, y: number) => `translate(${x.toFixed(1)} ${y.toFixed(1)})`

type Attrs = Record<string, string | number>
export function el(p: Element, name: string, a: Attrs = {}): SVGElement {
  const e = document.createElementNS('http://www.w3.org/2000/svg', name)
  for (const k in a) e.setAttribute(k, String(a[k]))
  p.append(e)
  return e
}
const drawn = new WeakMap<Element, Record<string, string>>()
/** Writes only what has changed: most of a picture at rest does not. */
export function set(e: Element, a: Attrs) {
  let was = drawn.get(e)
  if (!was) drawn.set(e, (was = {}))
  for (const k in a) {
    const v = typeof a[k] === 'number' ? String(+a[k].toFixed(2)) : (a[k] as string)
    if (was[k] !== v) e.setAttribute(k, (was[k] = v))
  }
}
export const box = (r: Rect): Attrs => ({ x: r.x, y: r.y, width: r.w, height: r.h })

/** A piece on its way to its bar, over a low arc; with no bar to go to it only lifts. */
export function fly(r: Rect, b: Rect | null, m: number): Rect {
  const to = b ?? r
  return { x: lerp(r.x, to.x, m), y: lerp(r.y, to.y, m) - Math.sin(m * Math.PI) * 10, w: lerp(r.w, to.w, m), h: lerp(r.h, to.h, m) }
}
/** Bars that grow by themselves start at now and go to both sides. */
export const away = (c: Stage, i: number) => Math.min(12, Math.abs(i + 0.5 - c.now)) * 0.009

const SIT = 'M3.2 14V7.6L2.6 3.6 5 5.2h2.4l2.4-1.6-.4 4c1.6 1.4 1.8 3.6 1.8 6.4Z'
const NAP = 'M1.5 14c-.6-3 .3-4.8 1-5.4L2.3 6.2l2 1.3c.8-.2 1.5-.2 2.1 0L8 6.3l.1 2c3.6-.6 6.9 1.5 6.6 5.7Z'
/** A cat 15 by 14: sitting, its eyes shining in the dark, or asleep. */
export function cat(p: Element, fur: string) {
  const sit = el(p, 'g')
  el(sit, 'path', { d: SIT, fill: fur })
  const tail = el(sit, 'path', { d: 'M10.8 13.2c3 0 3.4-2.2 2.4-4.4', fill: 'none', stroke: fur, 'stroke-width': 1.5, 'stroke-linecap': 'round' })
  const eyes = el(sit, 'path', { d: 'M4.9 7.1h.01M7.6 7.1h.01', stroke: '#ffe066', 'stroke-width': 1.5, 'stroke-linecap': 'round' })
  const nap = el(p, 'path', { d: NAP, fill: fur })
  return (transform: string, t: number, o: { sleep: number; shine: number; opacity: number }) => {
    set(sit, { transform, opacity: o.opacity * (1 - o.sleep) })
    set(nap, { transform, opacity: o.opacity * o.sleep })
    set(tail, { transform: `rotate(${(Math.sin(t * 1.7) * 14).toFixed(1)} 10.8 13.2)` })
    set(eyes, { opacity: o.shine })
  }
}

// Wider than any card, so nothing but its edges cuts it.
const [WEST, EAST] = [-660, 1000]
const LAND = `M${WEST} 120${Array.from({ length: (EAST - WEST) / 20 + 1 }, (_, i) => `L${WEST + i * 20} ${(101.5 + Math.sin(i * 0.37) * 1.8).toFixed(1)}`).join('')}V120Z`

/** The light of the picture now. light: 1 — day, 0 — night; am, pm: of the dawn and the dusk; lamp: of a street lamp. */
export type Light = { light: number; am: number; pm: number; lamp: number }
/**
 * The sky over the land at the hour of the card: the sun by the day of the year, the moon, clouds, birds, snow in winter.
 * white: what is seen only under snow, to be added to. gone: how much of it all is still there.
 */
export function sky(p: SVGGElement, id: string) {
  const g = el(p, 'g') as SVGGElement
  const backs = ['night', 'noon', 'morning', 'evening'].map((k) => el(g, 'rect', { fill: `url(#${id}-${k})` }))
  const [, noon, morning, evening] = backs
  const scatter = (i: number) => Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1 // the same at every visit
  const stars = Array.from({ length: 64 }, (_, i) => ({ y: scatter(i + 100), e: el(g, 'circle', { cx: lerp(WEST, EAST, scatter(i + 1)), r: i % 3 ? 0.8 : 1.2, fill: '#fff' }) }))
  const moon = el(g, 'g')
  el(moon, 'circle', { r: 20, fill: `url(#${id}-halo)`, opacity: 0.35 })
  el(moon, 'path', { d: 'M3-8A8.5 8.5 0 1 0 8 4 7.2 7.2 0 0 1 3-8Z', fill: '#fff3cf' })
  const sun = el(g, 'g')
  el(sun, 'circle', { r: 32, fill: `url(#${id}-halo)` })
  const disc = el(sun, 'circle', { r: 9 })
  const clouds = H24.slice(0, 8).map((i) => ({
    x: i * 178 + (i % 3) * 20, y: i % 2 ? 12 : 19, k: i % 2 ? 0.75 : 1,
    e: el(g, 'path', { class: 'cloud', d: 'M-20 10a8 8 0 0 1 1-16 13 13 0 0 1 24-4 10 10 0 0 1 13 10 5.5 5.5 0 0 1-1 10Z' }),
  }))
  const birds = [0, 1].map(() => el(g, 'path', { fill: 'none', stroke: '#33415c', 'stroke-width': 1.3, 'stroke-linecap': 'round' }))
  el(g, 'path', { class: 'land', d: LAND })
  const white = [el(g, 'path', { class: 'snow', d: LAND })]
  const flakes = Array.from({ length: 64 }, (_, i) => el(p, 'circle', { r: i % 3 ? 1 : 1.5, fill: '#fff' }))

  function draw(c: Stage, t: number, gone: number): Light {
    const { rise, set: down } = c.sun
    const h = c.now
    const light = smooth(rise - 0.4, rise + 1.3, h) * (1 - smooth(down - 1.3, down + 0.5, h))
    const am = Math.exp(-(((h - rise - 0.1) / 0.85) ** 2))
    const pm = Math.exp(-(((h - down) / 0.95) ** 2))
    const dim = 1 - light
    set(p, { style: `--d:${(light * 100).toFixed(1)}%` })
    set(g, { opacity: gone })
    backs.forEach((e) => set(e, box(c)))
    set(noon, { opacity: light })
    set(morning, { opacity: am * 0.95 })
    set(evening, { opacity: pm * 0.95 })
    const night = clamp(dim - am * 0.7 - pm * 0.7)
    stars.forEach(({ e, y }, i) => set(e, { cy: c.y + 6 + y * (c.h - 78), opacity: night * (0.65 + 0.35 * Math.sin(t * 1.3 + i * 2.1)) }))
    // Over the land from edge to edge, highest in the middle of its time; before and after it — under the land.
    const orbit = (f: number) => at(lerp(c.x + 46, c.x + c.w - 26, f), 104 - (f >= 0 && f <= 1 ? (c.h - 22) * Math.sin(Math.PI * f) ** 0.62 : -40 * Math.max(-f, f - 1)))
    set(sun, { transform: orbit((h - rise) / (down - rise)) })
    set(disc, { style: `fill:color-mix(in srgb,#fff0b0 ${(light * 100).toFixed(0)}%,#ffb060)` })
    set(moon, { transform: orbit(((h - down + 24) % 24) / (24 - down + rise)), opacity: clamp(dim * 1.4 - 0.4) })
    clouds.forEach(({ e, x, y, k }) => set(e, { transform: `${at(c.x + ((x + t * 2.2 * k) % 1424) - 30, c.y + y)} scale(${k})`, opacity: lerp(0.5, 0.95, light) }))
    birds.forEach((e, i) => {
      const f = 1.6 + Math.sin(t * 7 + i) * 1.5
      set(e, {
        d: `M-4 ${(-f).toFixed(1)}Q-2-2.5 0 0Q2-2.5 4 ${(-f).toFixed(1)}`,
        transform: at(c.x + c.w + 40 - ((t * 9 + i * 13) % (c.w + 180)), c.y + 22 + i * 6 + Math.sin(t * 0.8) * 3),
        opacity: clamp(light * 1.5 - 0.5),
      })
    })
    white.forEach((e) => set(e, { opacity: c.snow ? 1 : 0 }))
    flakes.forEach((e, i) => {
      if (!c.snow || i > c.w / 21) return set(e, { opacity: 0 })
      const y = (t * (7 + (i % 4) * 1.5) + i * 37) % (c.h + 6)
      set(e, { cx: c.x + ((i * 61 + Math.sin(t * 0.7 + i) * 7 + c.w) % c.w), cy: c.y + y, opacity: gone * 0.85 * clamp((c.h - 2 - y) / 10) })
    })
    return { light, am, pm, lamp: clamp(1.15 - light * 1.6) * (1 - c.a(Math.floor(h))) }
  }
  return { g, white, draw }
}
