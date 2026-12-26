import { afterEach, expect, test, vi } from 'vitest'

const was = (['localStorage', 'sessionStorage'] as const).map((n) => [n, Object.getOwnPropertyDescriptor(globalThis, n)] as const)
afterEach(() => {
  for (const [n, d] of was) d ? Object.defineProperty(globalThis, n, d) : Reflect.deleteProperty(globalThis, n)
  vi.resetModules()
})
/** A browser told to keep nothing for sites: the very word throws. */
const shut = () => {
  for (const [n] of was) Object.defineProperty(globalThis, n, { configurable: true, get: () => { throw new DOMException('Access is denied for this document.', 'SecurityError') } })
}

test('closed: the page gets a storage that lasts as long as it does', async () => {
  shut()
  expect((await import('./storage')).closed).toBe(true)
  expect([localStorage.length, localStorage.getItem('smd-a'), localStorage.key(0)]).toEqual([0, null, null])
  localStorage.setItem('smd-a', '1')
  localStorage.setItem('smd-b', '2')
  localStorage.removeItem('smd-a')
  expect([localStorage.length, localStorage.getItem('smd-b'), localStorage.key(0), localStorage.key(1), sessionStorage.length]).toEqual([1, '2', 'smd-b', null, 0])
})
test('closed: what reads the storage as it loads does load', async () => {
  shut()
  expect((await import('./devices/core/cost')).tariff.value).toBe('')
})
test('open: left as it is', async () => {
  const mine = { length: 0, getItem: () => null }
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: mine })
  expect((await import('./storage')).closed).toBe(false)
  expect(localStorage).toBe(mine)
})
