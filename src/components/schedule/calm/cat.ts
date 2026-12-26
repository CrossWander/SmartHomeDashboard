// «Кіт під лампою»: asleep under a floor lamp. An outage puts the lamp out, the cat opens its eyes and jumps onto the bar
// before now, to sit there as long as the chart stands; with the light it goes back to sleep.
import { H24, at, away, clamp, ease, el, lerp, cat as pet, set, type Scene } from './draw'

const FLICKER = [1, 1, 0.2, 0.9, 0.1, 0.6, 0, 0] // the lamp, before it goes out

export const cat: Scene = (p, id) => {
  const pool = el(p, 'ellipse', { cx: 170, cy: 107, rx: 128, ry: 8, fill: `url(#${id}-pool)` })
  const room = el(p, 'g')
  const floor = el(room, 'path', { stroke: 'var(--roof)', 'stroke-width': 2, 'stroke-linecap': 'round' })
  const cone = el(room, 'path', { d: 'M84 30 40 108H226L118 30Z', fill: `url(#${id}-cone)` })
  el(room, 'path', { d: 'M101 30V107M88 108h26', stroke: 'var(--muted)', 'stroke-width': 3, 'stroke-linecap': 'round' })
  const shade = el(room, 'path', { d: 'M90 4h22l12 28H78Z', fill: 'var(--lamp)', stroke: 'var(--roof)', 'stroke-width': 1.5, 'stroke-linejoin': 'round' })
  el(room, 'path', { d: 'M140 108q-6-12 8-12h66q14 0 8 12Z', fill: 'var(--accent)', opacity: 0.75 })
  const snore = [0, 1, 2].map((i) => {
    const z = el(p, 'text', { style: `font-size:${10 + i * 3}px;font-weight:650;fill:var(--muted)` })
    z.textContent = 'z'
    return z
  })
  const puss = pet(p, 'var(--fur)')

  return (c, t) => {
    const { T } = c
    const shine = c.calm ? 1 - clamp(T / 0.3) : FLICKER[Math.min(7, Math.floor(clamp(T / 0.24) * 8))]
    const here = 1 - clamp((T - 0.44) / 0.22)
    const wake = clamp((T - 0.22) / 0.08)
    const m = ease(clamp((T - 0.42) / 0.4))
    const grown = (i: number) => ease(clamp((T - 0.58 - away(c, i)) / 0.28))
    set(room, { opacity: here })
    set(floor, { d: `M${(c.x + 8).toFixed(0)} 109H${(c.x + c.w - 8).toFixed(0)}` })
    set(cone, { opacity: shine * 0.5 })
    set(pool, { opacity: shine * here })
    set(shade, { 'fill-opacity': lerp(0.15, 1, shine) })
    for (const i of H24) c.rise(i, grown(i))

    const n = Math.max(0, Math.floor(c.now) - 1)
    const b = c.bar(n)
    const z = lerp(3.9, 1.35, m)
    const x = lerp(150, b ? clamp(b.x + b.w / 2 - 7 * 1.35, c.x, c.x + c.w - 20) : 150, m)
    const top = b ? b.y + b.h * (1 - grown(n)) : 99
    const y = lerp(99 - 14 * 3.9, top - 14 * 1.35, m) - Math.sin(m * Math.PI) * 22
    const breath = 1 + 0.025 * Math.sin(t * 1.5) * (1 - wake)
    puss(`${at(x, y + 14 * z * (1 - breath))} scale(${z.toFixed(3)} ${(z * breath).toFixed(3)})`, t, { sleep: 1 - wake, shine: wake, opacity: !b ? here : c.room ? 1 : 1 - clamp((T - 0.8) / 0.15) })
    snore.forEach((e, i) => {
      const k = (t * 0.28 + i / 3) % 1
      set(e, { x: 206 + k * 18 + i * 2, y: 42 - k * 30, opacity: (1 - clamp(T / 0.15)) * Math.sin(k * Math.PI) * 0.9 })
    })
  }
}
