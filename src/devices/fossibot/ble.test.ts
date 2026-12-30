import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { createWebBluetoothTransport } from './ble'
import { SERVICE_UUID } from './protocol'

// A picked station is listened to for up to 3 s for its MAC before connecting (none heard in these fakes): the picker
// tests wait 3 s longer than the connect itself takes.
beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/**
 * A fake station: GATT connect fails `connectFails` times, service lookup fails `serviceFails` times. allowed: the
 * devices the browser keeps (getDevices); undefined, a browser without it.
 */
function fakeStation({ connectFails = 0, serviceFails = 0, serviceAlwaysFails = false, dropsAfterConnect = 0, allowed = undefined as string[] | undefined } = {}) {
  const char = { addEventListener: vi.fn(), removeEventListener: vi.fn(), startNotifications: vi.fn(async () => char), writeValue: vi.fn(async () => {}) }
  let svcCalls = 0
  let drops = 0
  const server = {
    getPrimaryService: vi.fn(async () => {
      if (drops++ < dropsAfterConnect) {
        gatt.connected = false // the station let go of the link it had just taken
        throw new DOMException('GATT Server is disconnected. Cannot retrieve services.', 'NetworkError')
      }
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
  const heard: Record<string, () => void> = {}
  const device = {
    name: 'POWER-0084',
    id: 'mine', // the browser's id of the user's own station
    gatt,
    addEventListener: vi.fn((type: string, cb: () => void) => (heard[type] = cb)),
    removeEventListener: vi.fn(),
    watchAdvertisements: vi.fn(async (_: { signal: AbortSignal }) => {}),
  }
  const requestDevice = vi.fn(async () => device)
  // The user's own station is the last of its name; the others are other stations, a neighbour's F2400 has the same name.
  const others: { name: string; id: string; gatt: { connected: boolean; connect: ReturnType<typeof vi.fn> } }[] = []
  const getDevices =
    allowed &&
    (async () =>
      allowed.map((name, i) => {
        if (name === device.name && i === allowed.lastIndexOf(name)) return device
        const other = { ...device, name, id: `other-${i}`, gatt: { connected: false, connect: vi.fn(async () => ((other.gatt.connected = true), server)), disconnect: vi.fn() } }
        others.push(other)
        return other
      }))
  vi.stubGlobal('navigator', { bluetooth: { requestDevice, ...(getDevices && { getDevices }) } })
  /** The station turns up: switched on, or brought near. */
  const advertise = (ev: unknown = {}) => (heard.advertisementreceived as ((e?: unknown) => void) | undefined)?.(ev)
  return { gatt, requestDevice, server, device, advertise, others }
}

test('resume: the station the browser already allowed, found by its name and connected with no picker', async () => {
  const s = fakeStation({ allowed: ['POWER-0001', 'POWER-0084'] })
  const done = createWebBluetoothTransport().resume!('POWER-0084', 'mine')
  await vi.advanceTimersByTimeAsync(2000)
  await expect(done).resolves.toBe('connected')
  expect(s.requestDevice).not.toHaveBeenCalled()
  expect(s.gatt.connected).toBe(true)
})

test('resume connects the kept device, not another station with the same name; with none kept it connects nothing', async () => {
  const s = fakeStation({ allowed: ['POWER-0084', 'POWER-0001', 'POWER-0084'] }) // a neighbour's F2400 first
  const done = createWebBluetoothTransport().resume!('POWER-0084', 'mine')
  await vi.advanceTimersByTimeAsync(2000)
  await expect(done).resolves.toBe('connected')
  expect(s.gatt.connected).toBe(true)
  expect(s.others.every((o) => o.gatt.connect.mock.calls.length === 0)).toBe(true)

  const t = createWebBluetoothTransport()
  const lines: string[] = []
  t.onLog?.((l) => lines.push(l))
  fakeStation({ allowed: ['POWER-0084', 'POWER-0084'] })
  await expect(t.resume!('POWER-0084', null)).resolves.toBe('unbound')
  expect(lines.join('\n')).toMatch(/2 станції POWER-0084/)
  fakeStation({ allowed: ['POWER-0001'] })
  await expect(createWebBluetoothTransport().resume!('POWER-0084', null)).resolves.toBe('unknown')
  fakeStation({ allowed: ['POWER-0084'] })
  await expect(createWebBluetoothTransport().resume!('POWER-0084', 'gone')).resolves.toBe('unknown') // its permission was taken back
})

/** An advertisement as Chrome hands it over: the station puts 0x99, its MAC and 0 in manufacturer data, so the
 *  «company» id is 0x99 with the MAC's first byte. */
const advert = (mac: string) => {
  const b = mac.split(':').map((x) => parseInt(x, 16))
  return { rssi: -60, manufacturerData: new Map([[(b[0] << 8) | 0x99, new DataView(Uint8Array.of(...b.slice(1), 0).buffer)]]) }
}

test('the picker asks for the station’s manufacturer data; its MAC is heard before connecting', async () => {
  const s = fakeStation()
  s.device.watchAdvertisements.mockImplementation(async () => void queueMicrotask(() => s.advertise(advert('08:92:72:3A:22:46'))))
  const t = createWebBluetoothTransport()
  const picked = t.connect()
  await vi.advanceTimersByTimeAsync(5000)
  await picked
  const ids = (s.requestDevice.mock.calls[0] as unknown as [{ optionalManufacturerData: number[] }])[0].optionalManufacturerData
  expect(ids).toHaveLength(256)
  expect(ids).toEqual(expect.arrayContaining([0x0899, 0x1c99]))
  expect(t.mac!()).toBe('08:92:72:3A:22:46')
  expect(s.gatt.connected).toBe(true)
})

test('a station not heard within 3 s still connects, with no MAC', async () => {
  const s = fakeStation()
  const t = createWebBluetoothTransport()
  const picked = t.connect()
  await vi.advanceTimersByTimeAsync(9000)
  await picked
  expect(t.mac!()).toBeNull()
  expect(s.gatt.connected).toBe(true)
})

test('the device picked has the browser’s id; none before a pick', async () => {
  fakeStation()
  const t = createWebBluetoothTransport()
  expect(t.deviceId!()).toBeNull()
  const picked = t.connect()
  await vi.advanceTimersByTimeAsync(5000)
  await picked
  expect(t.deviceId!()).toBe('mine')
})

test('resume: a station that is off is waited for, and connected once it turns up', async () => {
  const s = fakeStation({ allowed: ['POWER-0084'], connectFails: 1 })
  const done = createWebBluetoothTransport().resume!('POWER-0084', 'mine')
  await vi.advanceTimersByTimeAsync(60_000)
  expect(s.device.watchAdvertisements).toHaveBeenCalled()
  expect(s.gatt.connected).toBe(false)
  s.advertise()
  await vi.advanceTimersByTimeAsync(2000)
  await expect(done).resolves.toBe('connected')
})

test('resume: the browser drops the listening of a page left in the background without a word; the station switched on later is heard all the same', async () => {
  const s = fakeStation({ allowed: ['POWER-0084'], connectFails: 1 })
  let listening = false
  s.device.watchAdvertisements.mockImplementation(async ({ signal }) => {
    listening = true
    signal.addEventListener('abort', () => (listening = false))
  })
  const done = createWebBluetoothTransport().resume!('POWER-0084', 'mine')
  await vi.advanceTimersByTimeAsync(1000)
  expect(listening).toBe(true)
  listening = false // another tab, or another window
  await vi.advanceTimersByTimeAsync(10 * 60_000)
  expect(listening).toBe(true)
  s.advertise()
  await vi.advanceTimersByTimeAsync(2000)
  await expect(done).resolves.toBe('connected')
})

test('resume: a station that turned up and refused every try is waited for again, and so is one the browser cannot listen for just now', async () => {
  const s = fakeStation({ allowed: ['POWER-0084'], connectFails: 6 })
  const done = createWebBluetoothTransport().resume!('POWER-0084', 'mine')
  await vi.advanceTimersByTimeAsync(1000)
  s.advertise()
  s.device.watchAdvertisements.mockRejectedValueOnce(new DOMException('Bluetooth adapter not available.', 'NotFoundError')) // the computer has just woken up
  await vi.advanceTimersByTimeAsync(60_000)
  expect(s.gatt.connect).toHaveBeenCalledTimes(6)
  s.advertise()
  await vi.advanceTimersByTimeAsync(2000)
  await expect(done).resolves.toBe('connected')
})

test('resume: disconnecting while the station that turned up is still being connected stops the tries, and leaves no link', async () => {
  const s = fakeStation({ allowed: ['POWER-0084'], connectFails: 2 })
  const t = createWebBluetoothTransport()
  const done = t.resume!('POWER-0084', 'mine')
  await vi.advanceTimersByTimeAsync(0)
  s.advertise()
  await vi.advanceTimersByTimeAsync(0) // the first try after it failed: the next waits 2 s
  t.disconnect() // «Прибрати станцію»
  await vi.advanceTimersByTimeAsync(30_000)
  await expect(done).resolves.toBe('cancelled')
  expect(s.gatt.connected).toBe(false)
  expect(s.gatt.connect).toHaveBeenCalledTimes(2)
})

test('resume: a browser that keeps no allowed devices, or never allowed this one, or the picker opened meanwhile', async () => {
  fakeStation()
  await expect(createWebBluetoothTransport().resume!('POWER-0084', 'mine')).resolves.toBe('unsupported')
  fakeStation({ allowed: ['POWER-0001'] })
  await expect(createWebBluetoothTransport().resume!('POWER-0084', 'mine')).resolves.toBe('unknown')
  const s = fakeStation({ allowed: ['POWER-0084'], connectFails: 1 })
  const t = createWebBluetoothTransport()
  const waiting = t.resume!('POWER-0084', 'mine')
  await vi.advanceTimersByTimeAsync(1000)
  const picked = t.connect()
  await vi.advanceTimersByTimeAsync(6000)
  await picked
  await expect(waiting).resolves.toBe('cancelled')
  s.advertise() // turning up later connects nothing again
  expect(s.gatt.connect).toHaveBeenCalledTimes(2)
})

test('resume says in the log why it did not connect: what the browser remembers, the first try, the wait', async () => {
  const lines: string[] = []
  const logged = () => lines.join('\n')
  fakeStation({ allowed: ['POWER-0001'] })
  let t = createWebBluetoothTransport()
  t.onLog?.((l) => lines.push(l))
  await t.resume!('POWER-0084', 'mine')
  expect(logged()).toMatch(/не пам’ятає станцію POWER-0084.*POWER-0001/)

  const s = fakeStation({ allowed: ['POWER-0084'], connectFails: 1 })
  s.device.watchAdvertisements.mockRejectedValueOnce(new DOMException('Not supported on this platform.', 'NotSupportedError'))
  t = createWebBluetoothTransport()
  t.onLog?.((l) => lines.push(l))
  const done = t.resume!('POWER-0084', 'mine')
  const check = expect(done).rejects.toThrow()
  await vi.advanceTimersByTimeAsync(20_000)
  await check
  expect(logged()).toMatch(/Connection attempt failed/)
  expect(logged()).toMatch(/Not supported on this platform/)
})

test('a station that does not answer in time is not tried again: each try would hold the user as long', async () => {
  const s = fakeStation()
  s.gatt.connect.mockReturnValue(new Promise(() => {}))
  const check = expect(createWebBluetoothTransport().connect()).rejects.toMatchObject({ name: 'TimeoutError' })
  await vi.advanceTimersByTimeAsync(60_000)
  await check
  expect(s.gatt.connect).toHaveBeenCalledTimes(1)
})

test('a GATT connect that fails at first is retried (Android often refuses the first one)', async () => {
  const s = fakeStation({ connectFails: 2 })
  const done = createWebBluetoothTransport().connect()
  await vi.advanceTimersByTimeAsync(13_000)
  await expect(done).resolves.toBe('POWER-0084')
  expect(s.gatt.connect).toHaveBeenCalledTimes(3)
})

test('"No Services found" right after connecting is retried', async () => {
  const s = fakeStation({ serviceFails: 2 })
  const done = createWebBluetoothTransport().connect()
  await vi.advanceTimersByTimeAsync(8000)
  await expect(done).resolves.toBe('POWER-0084')
  expect(s.server.getPrimaryService).toHaveBeenCalledTimes(3)
})

test('the station dropping the link right after connecting is a failed try, tried again like a refused connect', async () => {
  const s = fakeStation({ dropsAfterConnect: 2 })
  const done = createWebBluetoothTransport().connect()
  await vi.advanceTimersByTimeAsync(13_000)
  await expect(done).resolves.toBe('POWER-0084')
  expect(s.gatt.connect).toHaveBeenCalledTimes(3)
  expect(s.gatt.connected).toBe(true)
})

test('a connect that keeps failing after the GATT link is up releases the link', async () => {
  const s = fakeStation({ serviceAlwaysFails: true })
  const done = createWebBluetoothTransport().connect()
  const check = expect(done).rejects.toThrow('No Services found')
  await vi.advanceTimersByTimeAsync(33_000)
  await check
  expect(s.gatt.disconnect).toHaveBeenCalled()
  expect(s.gatt.connected).toBe(false)
})

test('a reconnect that fails after the GATT link is up releases the link too', async () => {
  const s = fakeStation()
  const t = createWebBluetoothTransport()
  const first = t.connect()
  await vi.advanceTimersByTimeAsync(5000)
  await first
  s.server.getPrimaryService.mockRejectedValue(new DOMException('No Services found', 'NotFoundError'))
  const again = t.reconnect()
  const check = expect(again).rejects.toThrow('No Services found')
  await vi.advanceTimersByTimeAsync(5000)
  await check
  expect(s.gatt.connected).toBe(false)
})

test('a GATT step that never answers (Chrome on Windows after a dropped link) times out instead of hanging the reads for good', async () => {
  const s = fakeStation()
  const t = createWebBluetoothTransport()
  const first = t.connect()
  await vi.advanceTimersByTimeAsync(5000)
  await first
  s.server.getPrimaryService.mockReturnValue(new Promise(() => {}))
  const again = t.reconnect()
  const check = expect(again).rejects.toMatchObject({ name: 'TimeoutError', message: 'Тайм-аут 10 с' })
  await vi.advanceTimersByTimeAsync(30_000)
  await check
  expect(s.gatt.connected).toBe(false)
  // The same for turning notifications on.
  s.server.getPrimaryService.mockReset()
  const stuck = { addEventListener: vi.fn(), removeEventListener: vi.fn(), startNotifications: vi.fn(() => new Promise(() => {})), writeValue: vi.fn() }
  s.server.getPrimaryService.mockResolvedValue({ getCharacteristic: async () => stuck } as never)
  const third = t.reconnect()
  const check3 = expect(third).rejects.toMatchObject({ name: 'TimeoutError' })
  await vi.advanceTimersByTimeAsync(30_000)
  await check3
  expect(s.gatt.connected).toBe(false)
})

test('a reconnect refused at once listens for the station on the air, as the picker does, and connects once it is heard', async () => {
  // Windows Chrome: a device refused once keeps being refused until it is heard afresh; the picker's scan cleared it.
  const s = fakeStation()
  const t = createWebBluetoothTransport()
  const first = t.connect()
  await vi.advanceTimersByTimeAsync(5000)
  await first
  s.gatt.connect.mockRejectedValueOnce(new DOMException('Connection attempt failed.', 'NetworkError'))
  const again = t.reconnect()
  await vi.advanceTimersByTimeAsync(100)
  expect(s.device.watchAdvertisements).toHaveBeenCalled()
  s.advertise()
  await vi.advanceTimersByTimeAsync(2000)
  await expect(again).resolves.toBeUndefined()
  expect(s.gatt.connected).toBe(true)
})

test('a station not heard on the air either: the reconnect gives up in a while, for the next one to try', async () => {
  const s = fakeStation()
  const t = createWebBluetoothTransport()
  const first = t.connect()
  await vi.advanceTimersByTimeAsync(5000)
  await first
  s.gatt.connect.mockRejectedValue(new DOMException('Connection attempt failed.', 'NetworkError'))
  const again = t.reconnect()
  const check = expect(again).rejects.toThrow('станцію не чути')
  await vi.advanceTimersByTimeAsync(25_000)
  await check
})

test('letting go while a reconnect listens for the station stops it: no link comes up afterwards', async () => {
  const s = fakeStation()
  const t = createWebBluetoothTransport()
  const first = t.connect()
  await vi.advanceTimersByTimeAsync(5000)
  await first
  s.gatt.connect.mockRejectedValueOnce(new DOMException('Connection attempt failed.', 'NetworkError'))
  const again = t.reconnect()
  const check = expect(again).rejects.toThrow()
  await vi.advanceTimersByTimeAsync(100)
  t.disconnect()
  s.advertise()
  await vi.advanceTimersByTimeAsync(2000)
  await check
  expect(s.gatt.connected).toBe(false)
})

test('picked while another station of the list reads it (the browser gives the same device): letting go leaves that link up', async () => {
  const s = fakeStation()
  s.gatt.connected = true
  const t = createWebBluetoothTransport()
  const done = t.connect()
  await vi.advanceTimersByTimeAsync(5000)
  await done
  t.disconnect() // refused: the station is in the list already
  expect(s.gatt.disconnect).not.toHaveBeenCalled()
  expect(s.gatt.connected).toBe(true)
})

test('only its own device dropping the link counts as lost', async () => {
  const s = fakeStation()
  const t = createWebBluetoothTransport()
  const gone = vi.fn()
  t.onDisconnect(gone)
  const done = t.connect()
  await vi.advanceTimersByTimeAsync(5000)
  await done
  const onGone = s.device.addEventListener.mock.calls.find(([type]) => type === 'gattserverdisconnected')![1] as (e: object) => void
  onGone({ target: { name: 'POWER-0001' } }) // a device this transport picked before and let go
  expect(gone).not.toHaveBeenCalled()
  onGone({ target: s.device })
  expect(gone).toHaveBeenCalledTimes(1)
})

test('"show all devices" asks the browser for every device, still only our service', async () => {
  const s = fakeStation()
  const done = createWebBluetoothTransport().connect(true)
  await vi.advanceTimersByTimeAsync(5000)
  await done
  expect(s.requestDevice).toHaveBeenCalledWith({ acceptAllDevices: true, optionalServices: [SERVICE_UUID], optionalManufacturerData: expect.any(Array) })
})

test('connect steps are reported to the log', async () => {
  fakeStation({ connectFails: 1 })
  const t = createWebBluetoothTransport()
  const lines: string[] = []
  t.onLog?.((l) => lines.push(l))
  const done = t.connect()
  await vi.advanceTimersByTimeAsync(8000)
  await done
  expect(lines.join('\n')).toMatch(/POWER-0084/)
  expect(lines.join('\n')).toMatch(/повтор/i)
})
