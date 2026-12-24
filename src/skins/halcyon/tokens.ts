// A palette put on the site's own names of colours, so every card is in Halcyon's without knowing of it. Fills are the
// palette's (or the user's) as they are; a text takes the nearest shade that reads on everything it can lie on.
import { inkOn, mix, over, textShade } from '../contrast'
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

  // The page is lit at two places (halcyon.css), in Glass brightly: its cards let the light through.
  const glow = id === 'glass' ? [40, 40] : [16, 8]
  const spots = [mix(info, t.bg, glow[0]), mix(accent, t.bg, glow[1])]
  const card = over(t.surface, t.bg)
  const tint = (c: string, pct: number) => mix(c, card, pct)
  const grounds = [t.bg, ...spots].flatMap((page) => {
    const on = over(t.surface, page)
    return [page, over(t['surface-2'], page), on, over(t['surface-2'], on), over(t['surface-3'], on)]
  })
  const text = (c: string, ...tints: string[]) => textShade(c, [...grounds, ...tints])
  const panels = [tint(ok, 14), tint(warn, 14), tint(warn, 22)]
  const infoText = text(info)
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
    '--hover': t['surface-3'],
    '--track': t['surface-2'],
    '--idle': t['surface-3'],
    '--line': t.line,
    '--line-2': t.line,
    '--line-3': t.faint,
    '--text': text(t.text, ...panels),
    '--text-2': text(t['text-2'], ...panels),
    '--muted': text(t.muted),
    '--muted-2': text(t.faint),
    '--ok': text(ok, tint(ok, 14)),
    '--ok-fill': ok,
    '--ok-dim': tint(ok, 45),
    '--ok-bg': tint(ok, 14),
    '--ok-line': tint(ok, 40),
    '--warn': text(warn, tint(warn, 14), tint(warn, 22)),
    '--warn-fill': warn,
    '--warn-bg': tint(warn, 14),
    '--warn-line': tint(warn, 40),
    '--warn-soft': tint(warn, 22),
    '--band': tint(warn, 12),
    '--err': text(err),
    '--err-fill': err,
    '--info': infoText,
    '--info-fill': info,
    '--on-info': inkOn(infoText),
    '--in-area': tint(info, 35),
    '--accent': accent,
    '--accent-text': accentText,
    '--ink': inkOn(accent),
    '--link': accentText,
    '--shade': `color-mix(in srgb, ${t.bg} 62%, transparent)`,
    '--font': font,
    '--display': font,
    '--radius-card': `${22 * p.round}px`,
    '--radius-tile': `${20 * p.round}px`,
  }
}
