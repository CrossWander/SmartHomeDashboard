// «Дім»: a window an hour, under the sky of the hour now. A lit window is light; when outages come theirs go dark, and all
// fly out of the house into the bars. The cat sits in the window of the hour now, at night it sleeps there.
import { H24, box, cat, clamp, el, fly, set, sky, type Rect, type Scene } from './draw'

const at = (i: number): Rect => ({ x: 78 + (i % 8) * 24, y: 37 + Math.floor(i / 8) * 21, w: 16, h: 14 })
// Where each stands and how large; those far from the house are seen in a wide card alone.
const TREES = [[20, 1], [329, 0.62], [-58, 0.7], [-104, 1.05], [-190, 0.8], [-262, 1.1], [-330, 0.6], [-420, 0.95], [392, 1], [436, 0.7], [520, 1.1], [604, 0.75], [668, 1], [752, 0.65]]

export const house: Scene = (p, id) => {
  const s = sky(p, id)
  for (const [x, k] of TREES) {
    const t = el(s.g, 'g', { transform: `translate(${x} 106) scale(${k})` })
    el(t, 'path', { class: 'wire', d: 'M0 0V-20', 'stroke-width': 3.5 })
    el(t, 'path', { class: 'leaf', d: 'M0-62 11-42H6L15-26H9L18-11H-18L-9-26H-15L-6-42H-11Z' })
    s.white.push(el(t, 'path', { class: 'snow', d: 'M0-62 7-49 3-51 0-47-3-51-7-49ZM-13-26-6-39 0-34 6-39 13-26 7-30 0-25-7-30ZM-17-11-10-23 0-16 10-23 17-11 8-14 0-9-8-14Z' }))
  }
  const cone = el(s.g, 'path', { d: 'M294 58L275 106H314Z', fill: `url(#${id}-cone)` })
  el(s.g, 'path', { class: 'wire', d: 'M305 106V55q0-5-5-5h-5', 'stroke-width': 2.6 })
  const bulb = el(s.g, 'ellipse', { cx: 294, cy: 53, rx: 5.5, ry: 3.5, fill: '#ffe9b0' })

  const body = el(p, 'g')
  el(body, 'path', { class: 'wire', d: 'M104 27V12M99 16h10M101 12.5h6', 'stroke-width': 1.5 })
  el(body, 'rect', { class: 'roof', x: 222, y: 17, width: 13, height: 12 })
  const wall = { x: 69, y: 29, width: 202, height: 77 }
  el(body, 'rect', { ...wall, class: 'wall' })
  const warm = el(body, 'rect', { ...wall, fill: `url(#${id}-warm)` })
  el(body, 'rect', { class: 'roof', x: 69, y: 99, width: 202, height: 7 })
  el(body, 'rect', { class: 'roof', x: 64, y: 24, width: 212, height: 7, rx: 2 })
  s.white.push(
    el(body, 'path', { class: 'snow', d: 'M63 26q0-7 9-7 60-3 140 0h54q11 0 11 7 0 3-4 3t-5-2-6 0-6 3-7-3H98q-4 0-6 2t-6-1-7 0-6 2-6-1q-4 0-4-3Z' }),
    el(body, 'path', { class: 'snow', d: 'M220 18q0-4 8.5-4t8.5 4-3 2h-11q-3 2-3-2Z' }),
  )
  const garland = H24.slice(0, 17).map((i) => el(body, 'circle', { cx: 74 + i * 12, cy: 33 + (i % 4 === 2 ? 2.5 : i % 2 ? 1.6 : 0), r: 1.9, fill: ['#ff5d5d', '#ffd34d', '#55d98a', '#5cb4ff'][i % 4] }))
  const mist = el(p, 'ellipse', { cx: 170, cy: 104, ry: 13, fill: `url(#${id}-mist)` })
  const dark = H24.map(() => el(p, 'rect', { class: 'dark', rx: 2 }))
  const lit = H24.map(() => el(p, 'rect', { class: 'lit', rx: 2 }))
  const pet = cat(p, '#262b3d')

  return (c, t) => {
    const gone = 1 - clamp((c.T - 0.36) / 0.22)
    const n = Math.floor(c.now)
    const { am, pm, lamp } = s.draw(c, t, gone)
    set(body, { opacity: gone })
    set(mist, { rx: c.w * 0.52, opacity: am * 0.8 * gone })
    set(cone, { opacity: lamp * 0.75 })
    set(bulb, { opacity: 0.35 + 0.65 * lamp })
    set(warm, { opacity: Math.max(pm * 0.75, am * 0.4) })
    garland.forEach((e, i) => set(e, { opacity: c.garland ? (1 - c.a(n)) * (0.55 + 0.45 * Math.sin(t * 2.4 + i * 1.571)) : 0 }))
    for (const i of H24) {
      const m = c.m(i * 0.007)
      const r = fly(at(i), c.bar(i), m)
      const blink = 0.16 * Math.max(0, Math.sin(t * 0.45 + i * 2.399)) ** 24
      set(dark[i], { ...box(r), opacity: (1 - m) * (c.a(i) > 0 || blink > 0.01 ? 1 : 0) })
      set(lit[i], { ...box(r), opacity: (1 - m) * (1 - c.a(i)) * (1 - blink) })
      c.put(i, r, m)
    }
    const w = at(n)
    pet(`translate(${w.x + 0.8} ${w.y})`, t, { sleep: c.now < 6 || c.now >= 23 ? 1 : 0, shine: c.a(n), opacity: gone * gone })
  }
}
