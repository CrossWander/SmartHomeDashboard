// Colours counted, not hoped for: text of any palette and of any colour the user picks keeps 4.5:1 to what is under it.

type Rgb = [number, number, number]

/** #rrggbb or rgba(r, g, b, a). */
function parse(c: string): { rgb: Rgb; a: number } {
  if (c[0] === '#') return { rgb: [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) as Rgb, a: 1 }
  const [r, g, b, a = 1] = c.match(/[\d.]+/g)!.map(Number)
  return { rgb: [r, g, b], a }
}
const hex = (rgb: number[]) => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`

/** `pct` per cent of a in b, both solid. */
export function mix(a: string, b: string, pct: number): string {
  const [x, y] = [parse(a).rgb, parse(b).rgb]
  return hex(x.map((v, i) => (v * pct + y[i] * (100 - pct)) / 100))
}
/** What a colour, maybe translucent, looks like on a solid ground. */
export function over(c: string, ground: string): string {
  const { rgb, a } = parse(c)
  return mix(hex(rgb), ground, a * 100)
}

function luminance(c: string): number {
  const [r, g, b] = parse(c).rgb.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
/** WCAG's ratio of two solid colours, 1 to 21. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

/** On a fill: black or white, whichever reads better (one of them is always 4.5:1 or more). */
export const inkOn = (fill: string): '#000000' | '#ffffff' => (contrast('#000000', fill) >= contrast('#ffffff', fill) ? '#000000' : '#ffffff')

/**
 * The colour as text on every one of the grounds: itself when it reads on them all, else the nearest shade of it that
 * does — mixed with black or white per cent by per cent, so the hue stays.
 */
export function textShade(c: string, grounds: string[], min = 4.5): string {
  const worst = (x: string) => Math.min(...grounds.map((g) => contrast(x, g)))
  const end = worst('#000000') >= worst('#ffffff') ? '#000000' : '#ffffff'
  for (let pct = 0; pct < 100; pct++) {
    const shade = pct ? mix(end, c, pct) : c
    if (worst(shade) >= min) return shade
  }
  return end
}
