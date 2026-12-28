import { expect, test } from 'vitest'
import { contrast, hue, over } from '../contrast'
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
  onTints(v)
})

/** A status said on a panel of its own tint; the neutral texts on any of them (the hours over an outage, a field in a warning). */
function onTints(v: Record<string, string>) {
  for (const [a, b] of [['--ok', '--ok-bg'], ['--warn', '--warn-bg'], ['--warn', '--warn-soft'], ['--info', '--info-bg']]) expect(contrast(v[a], v[b]), `${a} on ${b}`).toBeGreaterThanOrEqual(4.5)
  for (const a of ['--text', '--text-2', '--muted', '--muted-2'])
    for (const b of ['--ok-bg', '--warn-bg', '--warn-soft', '--band']) expect(contrast(v[a], v[b]), `${a} on ${b}`).toBeGreaterThanOrEqual(4.5)
}

test.each(ALL)('%s %s: a tile filled with a status reads at both its ends, in any colour the user picks', (p, m) => {
  for (const edits of [{}, { ok: '#777777', warn: '#767676' }, { ok: '#ffffff', warn: '#000000' }]) {
    const v = skinVars(p, m, edits)
    for (const k of ['ok', 'warn']) for (const end of [`--${k}-fill`, `--${k}-lit`]) expect(contrast(v[`--on-${k}`], v[end]), `${end} ${v[end]}`).toBeGreaterThanOrEqual(4.5)
  }
})

test('the water of a station is blue in every palette, grey in the one without colours', () => {
  for (const [p, m] of ALL) {
    const at = hue(skinVars(p, m, { accent: '#ff0000', info: '#ff0000' })['--water'])
    if (p === 'monochrome') expect(at).toBe(0)
    else expect(at >= 190 && at <= 265, `${p} ${m} ${at}`).toBe(true)
  }
})

test('Dot’s face of dots is for the big numbers only: in small text it cannot be read', () => {
  const v = skinVars('dot', 'dark', {})
  expect(v['--display']).toMatch(/^'Doto Variable'/)
  expect(v['--font']).toMatch(/^'Inter Variable'/)
  expect(skinVars('mission', 'dark', {})['--font']).toMatch(/^'JetBrains Mono Variable'/)
})

test('the empty part of a bar shows on the page and on a card, in every palette', () => {
  for (const [p, m] of ALL) {
    const t = PALETTES[p].modes[m]!
    const v = skinVars(p, m, {})
    for (const k of ['--track', '--idle']) for (const g of [t.bg, over(t.surface, t.bg)]) expect(contrast(v[k], g), `${p} ${m} ${k}`).toBeGreaterThan(1.12)
  }
})

test('the page’s light is the palette’s, not the edits’: a pale «Вхід» must not wash the statuses out of Glass', () => {
  const v = skinVars('glass', 'dark', { info: '#ffff00', accent: '#ffffff' })
  const own = skinVars('glass', 'dark', {})
  for (const k of ['--spot-1', '--spot-2', '--ok', '--warn', '--err', '--muted']) expect(v[k], k).toBe(own[k])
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
      onTints(skinVars(p, m, { accent: c, ok: c, warn: c, err: c, info: c }))
    }
})

test('a palette’s own colours are the fills, and a text that reads already is left alone', () => {
  const v = skinVars('modern', 'dark', {})
  expect(v).toMatchObject({ '--bg': '#0b0e13', '--surface': '#151922', '--accent': '#8e9dff', '--ok-fill': '#7ee2a8', '--warn-fill': '#f7bd5c', '--ok': '#7ee2a8', '--text': '#eef1f7' })
  expect(skinVars('mission', 'dark', {})['--radius-card']).toBe('8.8px')
})

test('every font falls back to Inter: Figtree and Doto have no Cyrillic', () => {
  expect(fontStack(null)).toBe("'Inter Variable', system-ui, sans-serif")
  expect(fontStack('figtree')).toBe("'Figtree Variable', 'Inter Variable', system-ui, sans-serif")
  expect(skinVars('mission', 'dark', {})['--font']).toBe("'JetBrains Mono Variable', 'Inter Variable', system-ui, sans-serif")
})
