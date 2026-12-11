import { afterEach, expect, test, vi } from 'vitest'
import { keepData, persisted } from './persist'

afterEach(() => {
  vi.unstubAllGlobals()
  persisted.value = null
})
const storage = (already: boolean, granted: boolean) => {
  const s = { persisted: vi.fn(async () => already), persist: vi.fn(async () => granted) }
  vi.stubGlobal('navigator', { storage: s })
  return s
}

test('asks the browser to keep the site’s data, and says whether it will', async () => {
  const s = storage(false, true)
  await keepData()
  expect(s.persist).toHaveBeenCalledOnce()
  expect(persisted.value).toBe(true)
  storage(false, false)
  await keepData()
  expect(persisted.value).toBe(false) // the browser may still wipe it when the disk is nearly full
})

test('kept already: not asked again', async () => {
  const s = storage(true, false)
  await keepData()
  expect(s.persist).not.toHaveBeenCalled()
  expect(persisted.value).toBe(true)
})

test('a browser that cannot say: unknown, nothing asked', async () => {
  vi.stubGlobal('navigator', {})
  await keepData()
  expect(persisted.value).toBeNull()
})
