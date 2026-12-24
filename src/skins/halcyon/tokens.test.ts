import { expect, test } from 'vitest'
import { contrast, over } from '../contrast'
import { PALETTE_IDS, type Edits, type PaletteId } from '../look'
import { PALETTES } from './palettes'
import { fontStack, skinVars } from './tokens'

const TEXT = ['--text', '--text-2', '--muted', '--muted-2', '--ok', '--warn', '--err', '--info', '--link', '--accent-text']
const ALL = PALETTE_IDS.flatMap((p) => (['dark', 'light'] as const).filter((m) => PALETTES[p].modes[m]).map((m) => [p, m] as const))

/** The lowest contrast of a text with the page, a card on it, and a field or a chip on the card. */
function worst(p: PaletteId, m: 'dark' | 'light', edits: Edits = {}) {
  const t = PALETTES[p].modes[m]!
  const v = skinVars(p, m, edits)
  const card = over(t.surface, t.bg)
  const grounds = [t.bg, card, over(t['surface-2'], card), over(t['surface-3'], card)]
  return (k: string) => Math.min(...grounds.map((g) => contrast(v[k], g)))
}

test('all eleven palettes, Night dark only', () => {
  expect(Object.keys(PALETTES)).toEqual([...PALETTE_IDS])
  expect(ALL).toHaveLength(21)
  expect(PALETTES.night.modes.light).toBeUndefined()
  expect(skinVars('night', 'light', {})).toEqual(skinVars('night', 'dark', {}))
})

test.each(ALL)('%s %s: every text reads 4.5:1 on the page, a card and what lies on a card', (p, m) => {
  const of = worst(p, m)
  for (const k of TEXT) expect(of(k), k).toBeGreaterThanOrEqual(4.5)
  const v = skinVars(p, m, {})
  expect(contrast(v['--ink'], v['--accent'])).toBeGreaterThanOrEqual(4.5)
  expect(contrast(v['--on-info'], v['--info'])).toBeGreaterThanOrEqual(4.5)
  // A status said on a panel of its own tint.
  for (const [a, b] of [['--ok', '--ok-bg'], ['--warn', '--warn-bg'], ['--warn', '--warn-soft'], ['--text', '--warn-bg'], ['--text-2', '--ok-bg']])
    expect(contrast(v[a], v[b]), `${a} on ${b}`).toBeGreaterThanOrEqual(4.5)
})

test('Glass: a card over the brightest spot of the page still reads', () => {
  for (const m of ['dark', 'light'] as const) {
    const t = PALETTES.glass.modes[m]!
    const v = skinVars('glass', m, {})
    for (const spot of [v['--spot-1'], v['--spot-2']])
      for (const k of TEXT) expect(contrast(v[k], over(t.surface, spot)), `${m} ${k}`).toBeGreaterThanOrEqual(4.5)
  }
})

test('an edit is the fill as chosen, and its text still reads', () => {
  const light = skinVars('porcelain', 'light', { warn: '#ffffff', accent: '#ffff00' })
  expect(light['--warn-fill']).toBe('#ffffff')
  expect(light['--accent']).toBe('#ffff00')
  expect(light['--ink']).toBe('#000000')
  for (const c of ['#000000', '#ffffff', '#ff0000', '#00ff00', '#0000ff', '#808080'])
    for (const [p, m] of ALL) {
      const of = worst(p, m, { accent: c, ok: c, warn: c, err: c, info: c })
      for (const k of TEXT) expect(of(k), `${p} ${m} ${c} ${k}`).toBeGreaterThanOrEqual(4.5)
    }
})

test('a palette’s own colours are the fills, and a text that reads already is left alone', () => {
  const v = skinVars('modern', 'dark', {})
  expect(v).toMatchObject({ '--bg': '#0b0e13', '--surface': '#151922', '--accent': '#8e9dff', '--ok-fill': '#7ee2a8', '--warn-fill': '#ffb36b', '--ok': '#7ee2a8', '--text': '#eef1f7' })
  expect(skinVars('mission', 'dark', {})['--radius-card']).toBe('8.8px')
})

test('every font falls back to Inter: Figtree and Doto have no Cyrillic', () => {
  expect(fontStack(null)).toBe("'Inter Variable', system-ui, sans-serif")
  expect(fontStack('figtree')).toBe("'Figtree Variable', 'Inter Variable', system-ui, sans-serif")
  expect(skinVars('mission', 'dark', {})['--font']).toBe("'JetBrains Mono Variable', 'Inter Variable', system-ui, sans-serif")
})
