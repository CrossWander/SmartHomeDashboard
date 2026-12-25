import { afterEach, describe, expect, test, vi } from 'vitest'
import { nextTick } from 'vue'
import page from '../../index.html?raw'
import { DEFAULT_LOOK, readLook, shownOf, withColor, withoutColors, type Look } from './look'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

test('nothing stored: Halcyon, Modern, as the system says; Класичний once chosen stays', () => {
  expect(readLook(null, null)).toEqual({ skin: 'halcyon', palette: 'modern', mode: 'system', colors: {} })
  expect(readLook('{"skin":"classic"}', null).skin).toBe('classic')
})

test('the old smd-theme carries over as light or dark, until a look is stored', () => {
  expect(readLook(null, 'light')).toEqual({ ...DEFAULT_LOOK, mode: 'light' })
  expect(readLook(null, 'sepia').mode).toBe('system')
  expect(readLook('{"mode":"dark"}', 'light').mode).toBe('dark')
})

test('broken or unknown values fall back one by one', () => {
  expect(readLook('{', null)).toEqual(DEFAULT_LOOK)
  expect(readLook('"x"', null)).toEqual(DEFAULT_LOOK)
  expect(readLook('{"skin":"winamp","palette":"neon","mode":"dark","colors":[]}', null)).toEqual({ ...DEFAULT_LOOK, mode: 'dark' })
  expect(readLook('{"skin":"constructor","palette":"toString"}', null)).toEqual(DEFAULT_LOOK)
})

test('colour edits keep only #rrggbb of known palettes and roles', () => {
  const colors = { modern: { warn: '#7B61ff', ok: 'red', err: '#fff', bad: '#000000' }, neon: { warn: '#000000' }, night: null, dot: { ok: 'x' } }
  expect(readLook(JSON.stringify({ skin: 'halcyon', colors }), null)).toEqual({ ...DEFAULT_LOOK, skin: 'halcyon', colors: { modern: { warn: '#7b61ff' } } })
})

test('Night has no light mode: shown dark whatever is chosen; another palette brings light back', () => {
  const night: Look = { ...DEFAULT_LOOK, skin: 'halcyon', palette: 'night', mode: 'light' }
  expect(shownOf(night, true)).toBe('dark')
  expect(shownOf({ ...night, palette: 'porcelain' }, true)).toBe('light')
  expect(shownOf({ ...night, skin: 'classic' }, true)).toBe('light')
  expect(shownOf({ ...night, palette: 'dot', mode: 'system' }, false)).toBe('dark')
})

test('an edit and its reset touch only the current palette', () => {
  const a = withColor({ ...DEFAULT_LOOK, colors: { night: { ok: '#00ff00' } } }, 'warn', '#7b61ff')
  expect(a.colors).toEqual({ night: { ok: '#00ff00' }, modern: { warn: '#7b61ff' } })
  expect(withColor(a, 'ok', '#111111').colors.modern).toEqual({ warn: '#7b61ff', ok: '#111111' })
  expect(withoutColors(a).colors).toEqual({ night: { ok: '#00ff00' } })
  expect(a.colors.modern).toEqual({ warn: '#7b61ff' })
})

const store = (o: Record<string, string>) => ({ getItem: (k: string) => o[k] ?? null, setItem: (k: string, v: string) => void (o[k] = v), removeItem: (k: string) => void delete o[k] })

test('a change is kept on this device; the old key is left alone', async () => {
  const kept: Record<string, string> = { 'smd-theme': 'light' }
  vi.stubGlobal('localStorage', store(kept))
  const { look } = await import('./look')
  expect(look.value.mode).toBe('light')
  look.value = { ...look.value, skin: 'halcyon' }
  await nextTick()
  expect(JSON.parse(kept['smd-look'])).toEqual({ ...DEFAULT_LOOK, skin: 'halcyon', mode: 'light' })
  expect(kept['smd-theme']).toBe('light')
})

test('a look changed in another window is taken over, not written over', async () => {
  const kept: Record<string, string> = {}
  const heard: ((e: { key: string }) => void)[] = []
  vi.stubGlobal('localStorage', store(kept))
  vi.stubGlobal('addEventListener', (type: string, f: (e: { key: string }) => void) => type === 'storage' && heard.push(f))
  const { look } = await import('./look')
  kept['smd-look'] = JSON.stringify({ ...DEFAULT_LOOK, skin: 'halcyon', palette: 'dot', colors: { dot: { warn: '#7b61ff' } } })
  for (const f of heard) f({ key: 'smd-look' })
  look.value = { ...look.value, mode: 'dark' } // «Темна» pressed here
  await nextTick()
  expect(JSON.parse(kept['smd-look'])).toEqual({ skin: 'halcyon', palette: 'dot', mode: 'dark', colors: { dot: { warn: '#7b61ff' } } })
})

describe('index.html before the first paint', () => {
  const script = page.match(/<script>([\s\S]*?)<\/script>/)![1]
  function paint(kept: Record<string, string>, systemLight = false) {
    const css: Record<string, string> = {}
    const root = { dataset: {} as { theme?: string; skin?: string; palette?: string }, style: { setProperty: (k: string, v: string) => void (css[k] = v) } }
    new Function('localStorage', 'document', 'matchMedia', script)(store(kept), { documentElement: root }, () => ({ matches: systemLight }))
    return { ...root.dataset, css }
  }
  test('the theme as before: the old key, or the system', () => {
    expect(paint({ 'smd-theme': 'light' })).toEqual({ theme: 'light', skin: 'halcyon', palette: 'modern', css: {} })
    expect(paint({}, true).theme).toBe('light')
    expect(paint({ 'smd-theme': 'dark' }, true).theme).toBe('dark')
    expect(paint({ 'smd-look': '{', 'smd-theme': 'light' }).theme).toBe('light')
  })
  test('the skin, its palette and the colours kept for the mode shown', () => {
    const vars = JSON.stringify({ light: { '--bg': '#ffffff' }, dark: { '--bg': '#000000' } })
    const look = (l: Partial<Look>) => ({ 'smd-look': JSON.stringify({ ...DEFAULT_LOOK, skin: 'halcyon', ...l }), 'smd-look-vars': vars })
    expect(paint(look({ palette: 'dot' }), true)).toEqual({ theme: 'light', skin: 'halcyon', palette: 'dot', css: { '--bg': '#ffffff' } })
    expect(paint(look({ palette: 'night', mode: 'light' }), true)).toMatchObject({ theme: 'dark', css: { '--bg': '#000000' } })
    expect(paint(look({ skin: 'classic', palette: 'night', mode: 'light' }))).toMatchObject({ theme: 'light', skin: 'classic', css: {} })
    // Nothing chosen yet, or a skin of a later version: the default one, as look.ts reads it.
    expect(paint({ 'smd-look-vars': vars })).toMatchObject({ skin: 'halcyon', css: { '--bg': '#000000' } })
    expect(paint({ 'smd-look': '{"skin":"winamp"}' }).skin).toBe('halcyon')
  })
})
