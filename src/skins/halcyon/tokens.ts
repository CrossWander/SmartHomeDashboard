// A palette put on the site's own names of colours, so every card is in Halcyon's without knowing of it. Fills are the
// palette's (or the user's) as they are; a text takes the nearest shade that reads on everything it can lie on.
import { contrast, hue, inkOn, mix, over, textShade } from '../contrast'
import type { Edits, PaletteId } from '../look'
import { PALETTES, type Font } from './palettes'

const FAMILY = { figtree: 'Figtree', 'jetbrains-mono': 'JetBrains Mono', nunito: 'Nunito', doto: 'Doto' }
export const fontStack = (f: Font) => `${f ? `'${FAMILY[f]} Variable', ` : ''}'Inter Variable', system-ui, sans-serif`

/** CSS variables of a palette in a mode, with the user's colours over its own. */
export function skinVars(id: PaletteId, mode: 'light' | 'dark', edits: Edits): Record<string, string> {
  const p = PALETTES[id]
  const t = p.modes[mode] ?? p.modes.dark
  const accent = edits.accent ?? t.accent
  const ok = edits.ok ?? t.green
  const warn = edits.warn ?? t.orange
  const err = edits.err ?? t.red
  const info = edits.info ?? t.cyan

  // The page is lit at two places (halcyon.css), in Glass brightly: its cards let the light through. By the palette's own
  // colours: the background is not the user's to change, and every text is counted to read on it.
  const light = id === 'glass' ? [40, 40] : [16, 8]
  const spots = [mix(t.cyan, t.bg, light[0]), mix(t.accent, t.bg, light[1])]
  const card = over(t.surface, t.bg)
  const tint = (c: string, pct: number) => mix(c, card, pct)
  const grounds = [t.bg, ...spots].flatMap((page) => {
    const on = over(t.surface, page)
    return [page, over(t['surface-2'], page), on, over(t['surface-2'], on), over(t['surface-3'], on)]
  })
  const text = (c: string, ...tints: string[]) => textShade(c, [...grounds, ...tints])
  // A panel or an hour of a status, with a neutral text on it.
  const [okPanel, warnPanel, band] = [tint(ok, 14), tint(warn, 14), tint(warn, 12)]
  const neutral = (c: string) => text(c, okPanel, warnPanel, band)
  // Lines and the empty part of a bar, to show both on the page and on a card. Counted from the text over the one of the
  // two nearer to it: in some palettes surface-2 is the very colour of the page.
  const under = contrast(t.text, card) < contrast(t.text, t.bg) ? card : t.bg
  // A tile filled with a status: black or white on it, and its lit corner away from those words, so they read on both ends.
  const lit = (c: string) => mix(inkOn(c) === '#000000' ? '#ffffff' : '#000000', c, 22)
  const infoPanel = tint(info, 14)
  const infoText = text(info, infoPanel)
  const accentText = text(edits.accent ?? t['accent-text'])
  const font = fontStack(p.font)

  return {
    '--bg': t.bg,
    '--spot-1': spots[0],
    '--spot-2': spots[1],
    '--surface': t.surface,
    '--surface-solid': card, // Glass where the browser cannot blur
    '--surface-3': t['surface-3'],
    '--raised': t['surface-2'],
    '--raised-solid': over(t['surface-2'], card),
    '--hover': t['surface-3'],
    '--track': mix(t.text, under, 10),
    '--idle': mix(t.text, under, 16),
    '--axis': mix(t.text, under, 28),
    '--line': t.line,
    '--line-2': t.line,
    '--line-3': t.faint,
    '--text': neutral(t.text),
    '--text-2': neutral(t['text-2']),
    '--muted': neutral(t.muted),
    '--muted-2': neutral(t.faint),
    '--ok': text(ok, okPanel),
    '--ok-fill': ok,
    '--ok-lit': lit(ok),
    '--on-ok': inkOn(ok),
    '--ok-dim': tint(ok, 45),
    '--ok-bg': okPanel,
    '--ok-line': tint(ok, 40),
    '--warn': text(warn, warnPanel),
    '--warn-fill': warn,
    '--warn-lit': lit(warn),
    '--on-warn': inkOn(warn),
    '--warn-bg': warnPanel,
    '--warn-line': tint(warn, 40),
    '--warn-soft': warnPanel,
    '--fact-off': warn,
    '--glow-warn': tint(warn, 40),
    '--band': band,
    '--err': text(err),
    '--err-fill': err,
    '--water': hue(t.accent) >= 200 && hue(t.accent) <= 265 ? t.accent : t.cyan, // blue in every palette
    '--info': infoText,
    '--info-fill': info,
    '--info-bg': infoPanel,
    '--on-info': inkOn(infoText),
    '--in-area': tint(info, 35),
    '--glow-info': tint(info, 40),
    '--accent': accent,
    '--accent-text': accentText,
    '--ink': inkOn(accent),
    '--link': accentText,
    '--shade': `color-mix(in srgb, ${t.bg} 62%, transparent)`,
    '--font': p.font === 'doto' ? fontStack(null) : font, // a face of dots reads only when it is big
    '--display': font,
    '--radius-card': `${22 * p.round}px`,
    '--radius-tile': `${20 * p.round}px`,
  }
}
