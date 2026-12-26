// «Птахи на дротах»: sparks run along the wires, birds sit on the upper one, a stretch of it an hour. When outages come the
// birds fly off, the wire takes the colour of the outage at its hours and falls to the foot of the chart.
import { H24, at, away, clamp, ease, el, lerp, set, sky, type Scene, type Stage } from './draw'

const SPAN = 130 // units between the poles
const POLES = Array.from({ length: 13 }, (_, i) => 170 + (i - 6) * SPAN)
const BIRDS = [96, 107, 119, 216, 240, -22, -112, -100, -238, -384, -372, 356, 368, 470, 590, 602, 715]
/** The upper wire over the ground. */
const hang = (x: number) => {
  const p = ((((x - 40) % SPAN) + SPAN) % SPAN) / SPAN
  return 33 + 60 * p * (1 - p)
}
/** The wire over an hour. */
const stretch = (c: Stage, i: number, y: (x: number) => number) =>
  Array.from({ length: 9 }, (_, k) => {
    const x = c.x + ((i + k / 8) * c.w) / 24
    return `${k ? 'L' : 'M'}${x.toFixed(1)} ${y(x).toFixed(1)}`
  }).join('')

export const wires: Scene = (p, id) => {
  const s = sky(p, id)
  const poles = el(p, 'g')
  for (const x of POLES) el(poles, 'path', { class: 'wire', transform: `translate(${x} 0)`, d: 'M0 107V24M-13 33H13M-9 45H9M-13 33V29M13 33V29M-9 45v-4M9 45v-4', 'stroke-width': 3 })
  const low = el(p, 'path', { class: 'wire', 'stroke-width': 1.3 })
  const upper = el(p, 'g')
  const hours = H24.map(() => el(upper, 'path'))
  const sparks = H24.slice(0, 16).map(() => {
    const g = el(p, 'g')
    el(g, 'circle', { r: 9, fill: `url(#${id}-halo)` })
    el(g, 'circle', { r: 2.6, fill: '#fff6d0' })
    return g
  })
  const birds = BIRDS.map((x) => ({
    x,
    sits: el(p, 'path', { d: 'M-4.5 1C-3-4-1-6 1.5-6.5 2-8.5 5-8.5 5.2-6.2L7-5.5 5-4.8C4.5-1.5 1.5 0 0 0L-6 2.5Z', fill: 'var(--bird)' }),
    flies: el(p, 'path', { fill: 'none', stroke: 'var(--bird)', 'stroke-width': 1.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }),
  }))

  return (c, t) => {
    const { T } = c
    const gone = 1 - clamp((T - 0.4) / 0.24)
    const m = ease(clamp((T - 0.42) / 0.3))
    const y = (x: number) => lerp(hang(x), c.base + 1, m)
    s.draw(c, t, gone)
    set(poles, { opacity: gone, transform: at(0, m * 30) })
    set(low, { opacity: gone * 0.8, d: H24.map((i) => stretch(c, i, (x) => hang(x) + 12 + m * 30)).join('') })
    set(upper, { opacity: 1 - clamp((T - 0.86) / 0.14) })
    hours.forEach((e, i) => set(e, { d: stretch(c, i, y), class: c.a(i) > 0.5 ? 'seg off' : i + 0.5 < c.now ? 'seg' : 'seg fore' }))
    const many = Math.ceil(c.w / 85)
    sparks.forEach((e, i) => {
      if (i >= many) return set(e, { opacity: 0 })
      const x = c.x + ((t * 34 + i * 85) % (many * 85))
      set(e, { transform: at(x, y(x)), opacity: 1 - clamp(T / 0.2) })
    })
    birds.forEach(({ x, sits, flies }, i) => {
      const f = clamp((T - 0.04 - (i % 5) * 0.03) / 0.36)
      const hop = f ? 0 : Math.max(0, Math.sin(t * 0.9 + i * 2.4)) ** 30 * 3
      const to = at(x + (i % 2 ? 1 : -1) * f * f * 70, hang(x) - 1 - f * f * 70 - hop)
      set(sits, { transform: `${to} scale(${i % 2 ? 1 : -1} 1)`, opacity: f ? 0 : 1 })
      const wing = (-3 - Math.sin(t * 22 + i) * 3).toFixed(1)
      set(flies, f ? { d: `M-7 ${wing}Q-3-3 0 0Q3-3 7 ${wing}`, transform: to, opacity: clamp((1 - f) * 3) } : { opacity: 0 })
    })
    for (const i of H24) c.rise(i, ease(clamp((T - 0.58 - away(c, i)) / 0.28)))
  }
}
