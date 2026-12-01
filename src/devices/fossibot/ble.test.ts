import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { createWebBluetoothTransport } from './ble'
import { SERVICE_UUID } from './protocol'

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** A fake station: GATT connect fails `connectFails` times, service lookup fails `serviceFails` times. */
function fakeStation({ connectFails = 0, serviceFails = 0, serviceAlwaysFails = false } = {}) {
  const char = { addEventListener: vi.fn(), startNotifications: vi.fn(async () => char), writeValue: vi.fn(async () => {}) }
  let svcCalls = 0
  const server = {
    getPrimaryService: vi.fn(async () => {
      if (serviceAlwaysFails || svcCalls++ < serviceFails) throw new DOMException('No Services found', 'NotFoundError')
      return { getCharacteristic: async () => char }
    }),
  }
  let connects = 0
  const gatt = {
    connected: false,
    connect: vi.fn(async () => {
      if (connects++ < connectFails) throw new DOMException('Connection attempt failed.', 'NetworkError')
      gatt.connected = true
      return server
    }),
    disconnect: vi.fn(() => {
      gatt.connected = false
    }),
  }
  const device = { name: 'POWER-0084', gatt, addEventListener: vi.fn() }
  const requestDevice = vi.fn(async () => device)
  vi.stubGlobal('navigator', { bluetooth: { requestDevice } })
  return { gatt, requestDevice, server }
}

test('a GATT connect that fails at first is retried (Android often refuses the first one)', async () => {
  const s = fakeStation({ connectFails: 2 })
  const done = createWebBluetoothTransport().connect()
  await vi.advanceTimersByTimeAsync(10_000)
  await expect(done).resolves.toBe('POWER-0084')
  expect(s.gatt.connect).toHaveBeenCalledTimes(3)
})

test('"No Services found" right after connecting is retried', async () => {
  const s = fakeStation({ serviceFails: 2 })
  const done = createWebBluetoothTransport().connect()
  await vi.advanceTimersByTimeAsync(5000)
  await expect(done).resolves.toBe('POWER-0084')
  expect(s.server.getPrimaryService).toHaveBeenCalledTimes(3)
})

test('a connect that keeps failing after the GATT link is up releases the link', async () => {
  const s = fakeStation({ serviceAlwaysFails: true })
  const done = createWebBluetoothTransport().connect()
  const check = expect(done).rejects.toThrow('No Services found')
  await vi.advanceTimersByTimeAsync(10_000)
  await check
  expect(s.gatt.disconnect).toHaveBeenCalled()
  expect(s.gatt.connected).toBe(false)
})

test('a reconnect that fails after the GATT link is up releases the link too', async () => {
  const s = fakeStation()
  const t = createWebBluetoothTransport()
  const first = t.connect()
  await vi.advanceTimersByTimeAsync(2000)
  await first
  s.server.getPrimaryService.mockRejectedValue(new DOMException('No Services found', 'NotFoundError'))
  const again = t.reconnect()
  const check = expect(again).rejects.toThrow('No Services found')
  await vi.advanceTimersByTimeAsync(5000)
  await check
  expect(s.gatt.connected).toBe(false)
})

test('"show all devices" asks the browser for every device, still only our service', async () => {
  const s = fakeStation()
  const done = createWebBluetoothTransport().connect(true)
  await vi.advanceTimersByTimeAsync(2000)
  await done
  expect(s.requestDevice).toHaveBeenCalledWith({ acceptAllDevices: true, optionalServices: [SERVICE_UUID] })
})

test('connect steps are reported to the log', async () => {
  fakeStation({ connectFails: 1 })
  const t = createWebBluetoothTransport()
  const lines: string[] = []
  t.onLog?.((l) => lines.push(l))
  const done = t.connect()
  await vi.advanceTimersByTimeAsync(5000)
  await done
  expect(lines.join('\n')).toMatch(/POWER-0084/)
  expect(lines.join('\n')).toMatch(/повтор/i)
})
