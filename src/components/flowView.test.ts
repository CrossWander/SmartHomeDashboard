import { afterEach, expect, test, vi } from 'vitest'
import { nextTick } from 'vue'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

/** The site opened anew over what the browser keeps. */
async function fresh(kept: Record<string, string> = {}) {
  vi.resetModules()
  const mem = new Map(Object.entries(kept))
  vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v), removeItem: (k: string) => mem.delete(k) })
  const { look } = await import('../skins/look')
  const { flowView } = await import('./flowView')
  return { look, flowView, mem }
}
const classic = JSON.stringify({ skin: 'classic', palette: 'modern', mode: 'dark', colors: {} })

test('while nothing is chosen the drawing is the skin’s, and nothing is stored', async () => {
  const { look, flowView, mem } = await fresh({ 'smd-look': classic })
  expect(flowView.value).toBe('ring')
  look.value = { ...look.value, skin: 'halcyon' }
  await nextTick()
  expect(flowView.value).toBe('dial')
  expect(mem.has('smd-flow-view')).toBe(false)
})

test('a drawing chosen stays in both skins and is kept', async () => {
  const { look, flowView, mem } = await fresh({ 'smd-look': classic, 'smd-flow-view': 'ring' })
  look.value = { ...look.value, skin: 'halcyon' }
  expect(flowView.value).toBe('ring')
  flowView.value = 'arcs'
  await nextTick()
  expect(flowView.value).toBe('arcs')
  expect(mem.get('smd-flow-view')).toBe('arcs')
})

test('a drawing of a later version is as none', async () => {
  const { flowView } = await fresh({ 'smd-flow-view': 'sankey' })
  expect(flowView.value).toBe('dial')
})
