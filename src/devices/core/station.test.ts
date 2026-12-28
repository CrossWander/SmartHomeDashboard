import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { bluetoothSupport } from '../fossibot/ble'
import { fossibotF2400 } from '../fossibot/driver'
import type { Transport } from './driver'
import { asking, createStation, explainConnectError } from './station'
import { frame, regsFrom } from '../fossibot/fixtures'
import type { Point, RawMinute } from './history'
import type { Live } from './cloud/cloud'

const storage = vi.hoisted(() => ({
  load: null as null | (() => Promise<Point[]>),
  loads: [] as [string, boolean][],
  saved: [] as Point[][],
  savedIds: [] as string[],
  raw: [] as RawMinute[],
}))
vi.mock('./history', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./history')>()),
  loadHistory: (id: string, adopt = false) => {
    storage.loads.push([id, adopt])
    return storage.load ? storage.load() : Promise.resolve([])
  },
  saveHistory: async (id: string, p: Point[]) => {
    storage.savedIds.push(id)
    storage.saved.push(p)
  },
  saveRaw: async (_id: string, m: RawMinute) => {
    storage.raw.push(m)
  },
}))

// The minutes handed to the account (cloud.ts batches them; cloud.test.ts checks that).
const pushed = vi.hoisted(() => [] as [string, Point][])
const lived = vi.hoisted(() => [] as [string, Live][])
vi.mock('./cloud/cloud', () => ({
  pushPoint: (id: string, p: Point) => void pushed.push([id, p]),
  pushLive: (id: string, l: Live) => void lived.push([id, l]),
}))

/** A station stand-in; with `answering` on, every read gets its response frame back. */
function fakeTransport() {
  let onData: (chunk: Uint8Array) => void = () => {}
  let onDisconnect: () => void = () => {}
  const reads: string[] = []
  const t = {
    reads,
    answering: false,
    connect: vi.fn(async () => 'FOSSIBOT-F2400'),
    reconnect: vi.fn(async () => {}),
    read: vi.fn(async (kind: 'status' | 'settings') => {
      reads.push(kind)
      if (t.answering) onData(kind === 'status' ? statusFrame() : frame(0x03, regsFrom({ 66: 100, 67: 1000 })))
    }),
    onData: (cb: (chunk: Uint8Array) => void) => {
      onData = cb
    },
    onDisconnect: (cb: () => void) => {
      onDisconnect = cb
    },
    disconnect: vi.fn(),
    emit: (bytes: Uint8Array) => onData(bytes),
    drop: () => onDisconnect(),
  } satisfies Transport & Record<string, unknown>
  return t
}

const ok = () => 'ok' as const
const ID = 'FOSSIBOT-F2400' // what the fake transport connects to
const statusFrame = () => frame(0x04, regsFrom({ 56: 410, 59: 170 }))

beforeEach(() => {
  // Fixed start on a minute boundary: the history test counts minutes.
  vi.useFakeTimers({ now: new Date(2026, 10, 30, 12, 0, 0) })
})
afterEach(() => {
  storage.load = null
  storage.loads = []
  storage.saved = []
  storage.savedIds = []
  storage.raw = []
  pushed.length = 0
  lived.length = 0
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('resume', () => {
  test('opening the site connects to the remembered station by itself, and reads it', async () => {
    const t = Object.assign(fakeTransport(), { resume: vi.fn(async () => 'connected' as const) })
    t.answering = true
    const st = createStation(fossibotF2400, t, { support: ok, id: ID, persist: false })
    const done = st.resume()
    expect(st.waiting.value).toBe(true) // «Чекаю станцію»
    await done
    expect(t.resume).toHaveBeenCalledWith(ID, null)
    expect([st.state.value, st.waiting.value, st.remembers.value]).toEqual(['connected', false, true])
    await vi.advanceTimersByTimeAsync(10)
    expect(st.status.value).not.toBeNull()
  })

  test('a browser that keeps no allowed devices: idle, and it says so; a station not connected yet: nothing to resume', async () => {
    const t = Object.assign(fakeTransport(), { resume: vi.fn(async () => 'unsupported' as const) })
    const st = createStation(fossibotF2400, t, { support: ok, id: ID, persist: false })
    await st.resume()
    expect([st.state.value, st.remembers.value]).toEqual(['idle', false])
    await createStation(fossibotF2400, t, { support: ok, persist: false }).resume()
    expect(t.resume).toHaveBeenCalledTimes(1)
  })

  test('a station the browser does not remember, or one it fails to reach, is said in the bar, not left as «не підключено»', async () => {
    const t = Object.assign(fakeTransport(), { resume: vi.fn(async () => 'unknown' as const) })
    const st = createStation(fossibotF2400, t, { support: ok, id: ID, persist: false })
    await st.resume()
    expect(st.state.value).toBe('idle')
    expect(st.lastError.value).toMatch(/не пам’ятає.*Підключити станцію/)
    t.resume.mockRejectedValueOnce(new Error('браузер не стежить за станцією'))
    await st.resume()
    expect(st.lastError.value).toMatch(/браузер не стежить за станцією.*Підключити станцію/)
  })
})

describe('createStation', () => {
  test('browser without Web Bluetooth is unsupported and never connects', async () => {
    const t = fakeTransport()
    const st = createStation(fossibotF2400, t, { support: () => 'no-api' })
    expect(st.state.value).toBe('unsupported')
    await st.connect()
    expect(t.connect).not.toHaveBeenCalled()
  })

  test('the time left is the station’s estimate smoothed: one jumpy reading does not move it', async () => {
    const t = fakeTransport()
    const st = createStation(fossibotF2400, t, { support: ok })
    await st.connect()
    const read = (left: number) => t.emit(frame(0x04, regsFrom({ 56: 1000, 39: 19, 59: left })))
    read(3000)
    await vi.advanceTimersByTimeAsync(3000)
    read(3000)
    await vi.advanceTimersByTimeAsync(3000)
    read(1620)
    expect(st.status.value!.minutesLeft).toBe(3000)
    expect(st.status.value!.raw[59]).toBe(1620) // the station's own reading stays in the raw registers
  })

  test('each reading carries what went out over the same minutes as its time left', async () => {
    const t = fakeTransport()
    const st = createStation(fossibotF2400, t, { support: ok })
    await st.connect()
    const read = (out: number) => t.emit(frame(0x04, regsFrom({ 56: 1000, 39: out, 59: 1755 })))
    read(63)
    await vi.advanceTimersByTimeAsync(3000)
    read(63)
    await vi.advanceTimersByTimeAsync(3000)
    read(50)
    expect(st.status.value!.outTotal).toBe(50)
    expect(st.status.value!.outSmoothed).toBe(63)
  })

  test('each reading carries the discharge limit set in the station, 10 % until its settings are read', async () => {
    const t = fakeTransport()
    const st = createStation(fossibotF2400, t, { support: ok })
    await st.connect()
    const read = () => t.emit(frame(0x04, regsFrom({ 56: 400, 39: 420, 59: 100 })))
    read()
    expect(st.status.value!.floor).toBe(10)
    t.emit(frame(0x03, regsFrom({ 66: 200, 67: 1000 })))
    read()
    expect(st.status.value!.floor).toBe(20)
  })

  test('connect reads status at once, settings on the next tick, then status', async () => {
    const t = fakeTransport()
    t.answering = true
    const st = createStation(fossibotF2400, t, { support: ok })
    const p = st.connect()
    expect(st.state.value).toBe('connecting')
    await p
    expect(st.state.value).toBe('connected')
    expect(st.deviceName.value).toBe('FOSSIBOT-F2400')
    expect(t.reads).toEqual(['status'])
    await vi.advanceTimersByTimeAsync(3000)
    expect(t.reads).toEqual(['status', 'settings'])
    await vi.advanceTimersByTimeAsync(3000)
    expect(t.reads).toEqual(['status', 'settings', 'status'])
  })

  test('one request per tick: settings replace a status read about once a minute', async () => {
    const t = fakeTransport()
    t.answering = true
    const st = createStation(fossibotF2400, t, { support: ok })
    await st.connect()
    await vi.advanceTimersByTimeAsync(63_000)
    expect(t.reads).toHaveLength(22) // ticks at 0, 3, …, 63 s — never two at once
    expect(t.reads.filter((k) => k === 'settings')).toHaveLength(2)
    expect(st.state.value).toBe('connected')
  })

  test('a status frame updates status and lastUpdate', async () => {
    const t = fakeTransport()
    const st = createStation(fossibotF2400, t, { support: ok })
    await st.connect()
    t.emit(statusFrame())
    expect(st.status.value?.soc).toBe(41)
    expect(st.lastUpdate.value).toBe(Date.now())
  })

  test('received bytes are counted even when nothing decodes', async () => {
    const t = fakeTransport()
    const st = createStation(fossibotF2400, t, { support: ok })
    await st.connect()
    t.emit(new Uint8Array(20).fill(0xff))
    const bad = statusFrame()
    bad[100] ^= 1
    t.emit(bad)
    expect(st.status.value).toBeNull()
    expect(st.bytesIn.value).toBe(188)
    expect(st.rejected.value).toBe(1)
  })

  test('closing the device picker returns to idle without retrying', async () => {
    const t = fakeTransport()
    t.connect.mockRejectedValueOnce(new DOMException('User cancelled the requestDevice() chooser.', 'NotFoundError'))
    const st = createStation(fossibotF2400, t, { support: ok })
    await st.connect()
    expect(st.state.value).toBe('idle')
    expect(st.lastError.value).toBeNull()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(t.reconnect).not.toHaveBeenCalled()
  })

  test('a failed first connection returns to idle with an error', async () => {
    const t = fakeTransport()
    t.connect.mockRejectedValueOnce(new DOMException('GATT failed', 'NetworkError'))
    const st = createStation(fossibotF2400, t, { support: ok })
    await st.connect()
    expect(st.state.value).toBe('idle')
    expect(st.lastError.value).not.toBeNull()
  })

  test('lost link reconnects with growing pauses until it succeeds', async () => {
    const t = fakeTransport()
    t.reconnect.mockRejectedValueOnce(new Error('off')).mockRejectedValueOnce(new Error('off'))
    const st = createStation(fossibotF2400, t, { support: ok })
    await st.connect()
    t.drop()
    expect(st.state.value).toBe('reconnecting')

    await vi.advanceTimersByTimeAsync(999)
    expect(t.reconnect).toHaveBeenCalledTimes(0)
    await vi.advanceTimersByTimeAsync(1)
    expect(t.reconnect).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(2000)
    expect(t.reconnect).toHaveBeenCalledTimes(2)
    expect(st.state.value).toBe('reconnecting')
    await vi.advanceTimersByTimeAsync(3999)
    expect(t.reconnect).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1)
    expect(t.reconnect).toHaveBeenCalledTimes(3)
    expect(st.state.value).toBe('connected')
  })

  test('four unanswered requests in a row count as a lost link', async () => {
    const t = fakeTransport()
    t.answering = true
    const st = createStation(fossibotF2400, t, { support: ok })
    await st.connect()
    await vi.advanceTimersByTimeAsync(30_000)
    t.answering = false
    await vi.advanceTimersByTimeAsync(12_000)
    expect(st.state.value).toBe('connected')
    await vi.advanceTimersByTimeAsync(3000)
    expect(st.state.value).toBe('reconnecting')
  })

  test('a background tab whose timers wake once a minute is not a lost link', async () => {
    const t = fakeTransport()
    t.answering = true
    const st = createStation(fossibotF2400, t, { support: ok })
    await st.connect()
    for (let i = 0; i < 5; i++) {
      vi.setSystemTime(Date.now() + 60_000) // the browser held timers back for a minute
      await vi.advanceTimersByTimeAsync(3000)
    }
    expect(st.state.value).toBe('connected')
    expect(t.reconnect).not.toHaveBeenCalled()
  })

  test('status frames are written to history once per minute', async () => {
    const t = fakeTransport()
    const st = createStation(fossibotF2400, t, { support: ok })
    await st.connect()
    t.emit(statusFrame())
    await vi.advanceTimersByTimeAsync(30_000)
    t.emit(statusFrame())
    expect(st.history.value).toEqual([])
    await vi.advanceTimersByTimeAsync(31_000)
    t.emit(statusFrame())
    expect(st.history.value).toHaveLength(1)
    expect(st.history.value[0].soc).toBe(41)
  })

  test('a minute recorded before saved history has loaded does not overwrite it', async () => {
    const old: Point = { t: Date.now() - 3600_000, soc: 90, inW: 0, outW: 300 }
    let release!: (p: Point[]) => void
    storage.load = () => new Promise((r) => (release = r))
    const t = fakeTransport()
    const st = createStation(fossibotF2400, t, { support: ok, id: ID })
    await st.connect()
    t.emit(statusFrame())
    await vi.advanceTimersByTimeAsync(61_000)
    t.emit(statusFrame()) // a minute finishes while storage is still loading
    expect(storage.saved).toEqual([])
    release([old])
    await vi.advanceTimersByTimeAsync(0)
    expect(st.history.value[0]).toEqual(old)
    expect(storage.saved.at(-1)?.[0]).toEqual(old)
  })

  test('saved and new minutes are merged in time order, one point per minute', async () => {
    const at = (m: number): Point => ({ t: new Date(2026, 10, 30, 11, m).getTime(), soc: 50, inW: 0, outW: 0 })
    let release!: (p: Point[]) => void
    storage.load = () => new Promise((r) => (release = r))
    const st = createStation(fossibotF2400, fakeTransport(), { support: ok, id: ID })
    st.history.value = [at(30), at(10)]
    release([at(20), at(10)])
    await vi.advanceTimersByTimeAsync(0)
    expect(st.history.value.map((p) => p.t)).toEqual([at(10).t, at(20).t, at(30).t])
  })

  test('each recorded minute goes to the account too; the demo station’s do not', async () => {
    const t = fakeTransport()
    const st = createStation(fossibotF2400, t, { support: ok, id: ID })
    await st.connect()
    t.emit(statusFrame())
    await vi.advanceTimersByTimeAsync(61_000)
    t.emit(statusFrame())
    expect(pushed).toEqual([[ID, st.history.value[0]]])
    const d = fakeTransport()
    const demo = createStation(fossibotF2400, d, { support: ok, persist: false })
    await demo.connect()
    d.emit(statusFrame())
    await vi.advanceTimersByTimeAsync(61_000)
    d.emit(statusFrame())
    expect(pushed).toHaveLength(1)
  })

  test('each recorded minute goes to live with the raw registers, at the reading’s time; the demo’s does not', async () => {
    const t = fakeTransport()
    const st = createStation(fossibotF2400, t, { support: ok, id: ID })
    await st.connect()
    t.emit(frame(0x03, regsFrom({ 66: 100, 67: 1000 })))
    t.emit(statusFrame())
    await vi.advanceTimersByTimeAsync(61_000)
    t.emit(statusFrame())
    expect(lived).toEqual([[ID, { t: Date.now(), s: regsFrom({ 56: 410, 59: 170 }), c: regsFrom({ 66: 100, 67: 1000 }), p: st.history.value[0] }]])
    const d = fakeTransport()
    const demo = createStation(fossibotF2400, d, { support: ok, persist: false })
    await demo.connect()
    d.emit(statusFrame())
    await vi.advanceTimersByTimeAsync(61_000)
    d.emit(statusFrame())
    expect(lived).toHaveLength(1)
  })

  test('the demo station neither loads nor saves history', async () => {
    let loads = 0
    storage.load = async () => (loads++, [])
    const t = fakeTransport()
    const st = createStation(fossibotF2400, t, { support: ok, persist: false })
    await st.connect()
    t.emit(statusFrame())
    await vi.advanceTimersByTimeAsync(61_000)
    t.emit(statusFrame())
    expect(st.history.value).toHaveLength(1)
    expect(loads).toBe(0)
    expect(storage.saved).toEqual([])
    expect(storage.raw).toEqual([])
  })

  test('the raw registers are saved every minute, the settings ones only when they changed', async () => {
    const t = fakeTransport()
    t.answering = true
    const st = createStation(fossibotF2400, t, { support: ok })
    await st.connect()
    await vi.advanceTimersByTimeAsync(3 * 60_000 + 5000)
    expect(storage.raw).toHaveLength(3)
    expect(storage.raw.every((m) => m.s.length === 80 && m.s[56] === 410)).toBe(true)
    expect(storage.raw.map((m) => m.c?.[66])).toEqual([100, undefined, undefined])
  })

  test('battery cycles count from the stored week, go on with each new minute, and are kept', async () => {
    const kept = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) })
    const at = (h: number, soc: number): Point => ({ t: Date.now() - h * 3600_000, soc, inW: 0, outW: 0 })
    storage.load = async () => [at(2, 90), at(1, 60)]
    const t = fakeTransport()
    const st = createStation(fossibotF2400, t, { support: ok, id: ID })
    await vi.advanceTimersByTimeAsync(0)
    expect(st.wear.value?.pct).toBe(30)
    await st.connect()
    t.emit(statusFrame()) // 41 %
    await vi.advanceTimersByTimeAsync(61_000)
    t.emit(statusFrame())
    await vi.advanceTimersByTimeAsync(0)
    expect(st.wear.value?.pct).toBe(49)
    expect(JSON.parse(kept.get(`smd-battery-wear:${ID}`)!).pct).toBe(49)
  })

  test('the demo station counts cycles but does not keep them', async () => {
    const setItem = vi.fn()
    vi.stubGlobal('localStorage', { getItem: () => null, setItem })
    const t = fakeTransport()
    const st = createStation(fossibotF2400, t, { support: ok, persist: false })
    st.wear.value = { since: 0, t: 0, ref: 60, pct: 0 }
    await st.connect()
    t.emit(statusFrame())
    await vi.advanceTimersByTimeAsync(61_000)
    t.emit(statusFrame())
    await vi.advanceTimersByTimeAsync(0)
    expect(st.wear.value?.pct).toBe(19)
    expect(setItem).not.toHaveBeenCalled()
  })

  test('"show all devices" reaches the transport, and the log keeps transport and station events', async () => {
    const t = fakeTransport()
    let logCb: (l: string) => void = () => {}
    const tl = Object.assign(t, { onLog: (cb: (l: string) => void) => (logCb = cb) })
    const st = createStation(fossibotF2400, tl, { support: ok })
    await st.connect(true)
    expect(t.connect).toHaveBeenCalledWith(true)
    logCb('Підключено, запитую дані')
    t.drop()
    const text = st.log.value.join('\n')
    expect(text).toMatch(/Підключено, запитую дані/)
    expect(text).toMatch(/Зв’язок втрачено/)
  })

  test('the live readings of the last hour are kept in memory for the short charts, not saved', async () => {
    const t = fakeTransport()
    t.answering = true
    const st = createStation(fossibotF2400, t, { support: ok, id: ID })
    await st.connect()
    await vi.advanceTimersByTimeAsync(9_000)
    expect(st.recent.value.map((p) => p.soc)).toEqual([41, 41, 41]) // a status every 3 s, the settings read in between
    expect(st.recent.value[0]).toMatchObject({ t: Date.now() - 9_000, inW: 0, grid: false })
    await vi.advanceTimersByTimeAsync(3600_000)
    expect(st.recent.value[0].t).toBeGreaterThanOrEqual(Date.now() - 3600_000)
    expect(st.history.value.length).toBeLessThanOrEqual(61) // the stored history stays a minute a point
  })

  test('history remembers whether the grid was present each minute', async () => {
    const t = fakeTransport()
    const st = createStation(fossibotF2400, t, { support: ok })
    await st.connect()
    t.emit(frame(0x04, regsFrom({ 22: 5000, 56: 410 }))) // grid at 50 Hz
    await vi.advanceTimersByTimeAsync(60_000)
    t.emit(statusFrame())
    await vi.advanceTimersByTimeAsync(60_000)
    t.emit(statusFrame())
    expect(st.history.value.map((p) => p.grid)).toEqual([true, false])
  })

  test('crcIgnored turns on once three frames in a row fail the checksum', async () => {
    const t = fakeTransport()
    const st = createStation(fossibotF2400, t, { support: ok })
    await st.connect()
    const bad = statusFrame()
    bad[100] ^= 1
    t.emit(bad)
    t.emit(bad)
    expect(st.crcIgnored.value).toBe(false)
    t.emit(bad)
    expect(st.crcIgnored.value).toBe(true)
  })

  test('a new station takes the Bluetooth name of the first device it connects to, then loads and saves under it', async () => {
    const bind = vi.fn(() => null)
    const t = fakeTransport()
    t.answering = true
    const st = createStation(fossibotF2400, t, { support: ok, bind })
    expect(st.id.value).toBeNull()
    expect(storage.loads).toEqual([])
    await st.connect()
    expect(bind).toHaveBeenCalledWith(ID)
    expect(st.id.value).toBe(ID)
    expect(storage.loads).toEqual([[ID, false]])
    await vi.advanceTimersByTimeAsync(61_000)
    expect(storage.savedIds.at(-1)).toBe(ID)
  })

  test('a known station shows its Bluetooth name before connecting, and the first station takes the old stored data', () => {
    const st = createStation(fossibotF2400, fakeTransport(), { support: ok, id: 'POWER-0084', adopt: true })
    expect(st.deviceName.value).toBe('POWER-0084')
    expect(storage.loads).toEqual([['POWER-0084', true]])
  })

  test('a known station refuses another device picked in the browser list', async () => {
    const t = fakeTransport()
    const st = createStation(fossibotF2400, t, { support: ok, id: 'POWER-0084' })
    await st.connect()
    expect(st.state.value).toBe('idle')
    expect(st.lastError.value).toMatch(/FOSSIBOT-F2400.*POWER-0084/)
    expect(t.disconnect).toHaveBeenCalled()
    expect(t.reads).toEqual([])
    expect(st.deviceName.value).toBe('POWER-0084')
  })

  test('a new station refused by the list stays new and says why', async () => {
    const t = fakeTransport()
    const st = createStation(fossibotF2400, t, { support: ok, bind: () => 'Ця станція вже є у списку.' })
    await st.connect()
    expect(st.state.value).toBe('idle')
    expect(st.lastError.value).toBe('Ця станція вже є у списку.')
    expect(st.id.value).toBeNull()
    expect(t.disconnect).toHaveBeenCalled()
    expect(storage.loads).toEqual([])
  })

  test('user disconnect stops polling and does not reconnect', async () => {
    const t = fakeTransport()
    const st = createStation(fossibotF2400, t, { support: ok })
    await st.connect()
    st.disconnect()
    t.drop() // the browser fires gattserverdisconnected afterwards
    expect(st.state.value).toBe('idle')
    expect(t.disconnect).toHaveBeenCalled()
    const reads = t.reads.length
    await vi.advanceTimersByTimeAsync(120_000)
    expect(t.reads.length).toBe(reads)
    expect(t.reconnect).not.toHaveBeenCalled()
  })
})

describe('the station itself, not its name: every F2400 is «POWER-0084», a neighbour’s too', () => {
  const keep = () => {
    const kept = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) })
    return kept
  }
  /** The browser's id of the device picked: one per device and site. */
  const withDevice = (dev: string) => Object.assign(fakeTransport(), { deviceId: vi.fn(() => dev) })

  test('a device not confirmed on this browser: its charge is asked about, nothing is recorded until «Так», then it is kept', async () => {
    const kept = keep()
    const t = withDevice('mine')
    t.answering = true
    const st = createStation(fossibotF2400, t, { support: ok })
    const done = st.connect()
    await vi.advanceTimersByTimeAsync(10)
    expect(asking.value).toMatchObject({ name: ID, soc: 41, other: false })
    expect([st.state.value, st.id.value, st.status.value]).toEqual(['connecting', null, null])
    await vi.advanceTimersByTimeAsync(120_000) // the user looks at the station's screen
    expect([storage.savedIds, storage.raw, lived]).toEqual([[], [], []])
    asking.value!.answer(true)
    await done
    expect(asking.value).toBeNull()
    expect([st.state.value, st.id.value]).toEqual(['connected', ID])
    expect(kept.get(`smd-ble-id:${ID}`)).toBe('mine')
    await vi.advanceTimersByTimeAsync(10)
    expect(st.status.value?.soc).toBe(41)
  })

  test('«Ні, інша»: let go, nothing kept, a new station stays new and says to pick another', async () => {
    const kept = keep()
    const t = withDevice('neighbour')
    t.answering = true
    const st = createStation(fossibotF2400, t, { support: ok })
    const done = st.connect()
    await vi.advanceTimersByTimeAsync(10)
    asking.value!.answer(false)
    await done
    expect([st.state.value, st.id.value, st.status.value, asking.value]).toEqual(['idle', null, null, null])
    expect(st.lastError.value).toMatch(/виберіть .*іншу/)
    expect(t.disconnect).toHaveBeenCalled()
    expect([...kept.keys()]).toEqual([])
    expect(storage.loads).toEqual([])
  })

  test('the device confirmed before is taken at once; another with the same name is asked about again, and kept off', async () => {
    const kept = keep()
    kept.set(`smd-ble-id:${ID}`, 'mine')
    const t = withDevice('mine')
    t.answering = true
    const st = createStation(fossibotF2400, t, { support: ok, id: ID, persist: false })
    await st.connect()
    expect([st.state.value, asking.value]).toEqual(['connected', null])
    st.disconnect()
    t.deviceId.mockReturnValue('neighbour')
    const done = st.connect()
    await vi.advanceTimersByTimeAsync(10)
    expect(asking.value).toMatchObject({ name: ID, other: true })
    asking.value!.answer(false)
    await done
    expect(st.state.value).toBe('idle')
    expect(kept.get(`smd-ble-id:${ID}`)).toBe('mine')
  })

  test('a device that does not answer is not asked about: it is let go with a reason', async () => {
    keep()
    const t = withDevice('mine') // not answering
    const st = createStation(fossibotF2400, t, { support: ok })
    const done = st.connect()
    await vi.advanceTimersByTimeAsync(9000)
    await done
    expect([st.state.value, st.id.value, asking.value]).toEqual(['idle', null, null])
    expect(st.lastError.value).toMatch(/не відповіла/)
  })

  test('opening the site connects only to the kept device; with none kept it connects nothing and asks to pick', async () => {
    const kept = keep()
    const t = Object.assign(withDevice('mine'), { resume: vi.fn(async () => 'unbound' as const) })
    const st = createStation(fossibotF2400, t, { support: ok, id: ID, persist: false })
    await st.resume()
    expect(t.resume).toHaveBeenLastCalledWith(ID, null)
    expect(st.state.value).toBe('idle')
    expect(st.lastError.value).toMatch(/однакове ім’я/)
    kept.set(`smd-ble-id:${ID}`, 'mine')
    t.resume.mockResolvedValueOnce('connected' as never)
    await st.resume()
    expect(t.resume).toHaveBeenLastCalledWith(ID, 'mine')
    expect(st.state.value).toBe('connected')
  })
})

describe('the station by the MAC it advertises: known on every device of the account', () => {
  const MINE = '08:92:72:3A:22:46'
  const keep = () => {
    const kept = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => void kept.set(k, v),
      removeItem: (k: string) => void kept.delete(k),
    })
    return kept
  }
  const heard = (dev: string, mac: string | null) => Object.assign(fakeTransport(), { deviceId: vi.fn(() => dev), mac: vi.fn(() => mac) })

  test('the MAC of the station already known: connected with no question, on a device that never confirmed it', async () => {
    const kept = keep()
    kept.set('smd-station-macs', JSON.stringify({ [ID]: MINE }))
    const t = heard('new-browser-id', MINE)
    t.answering = true
    const st = createStation(fossibotF2400, t, { support: ok, id: ID, persist: false })
    await st.connect()
    expect([st.state.value, asking.value, st.mac.value]).toEqual(['connected', null, MINE])
    expect(kept.get(`smd-ble-id:${ID}`)).toBe('new-browser-id')
  })

  test('another MAC under the same name is refused at once, both named; nothing asked, nothing read', async () => {
    const kept = keep()
    kept.set('smd-station-macs', JSON.stringify({ [ID]: MINE }))
    kept.set(`smd-ble-id:${ID}`, 'mine')
    const t = heard('mine', '1C:DB:D4:18:D8:B2') // even a device id kept here does not outweigh the MAC
    const st = createStation(fossibotF2400, t, { support: ok, id: ID, persist: false })
    await st.connect()
    expect([st.state.value, asking.value]).toEqual(['idle', null])
    expect(st.lastError.value).toMatch(/18:D8:B2.*3A:22:46/)
    expect(t.reads).toEqual([])
  })

  test('no MAC known yet: asked by the charge, and «Так» keeps the MAC for the account', async () => {
    const kept = keep()
    const t = heard('mine', MINE)
    t.answering = true
    const st = createStation(fossibotF2400, t, { support: ok })
    const done = st.connect()
    await vi.advanceTimersByTimeAsync(10)
    asking.value!.answer(true)
    await done
    expect(JSON.parse(kept.get('smd-station-macs')!)).toEqual({ [ID]: MINE })
    expect(st.mac.value).toBe(MINE)
  })

  test('the device confirmed before, MAC not known yet: the MAC is taken from it with no question', async () => {
    const kept = keep()
    kept.set(`smd-ble-id:${ID}`, 'mine')
    const st = createStation(fossibotF2400, heard('mine', MINE), { support: ok, id: ID, persist: false })
    await st.connect()
    expect([st.state.value, asking.value, st.mac.value]).toEqual(['connected', null, MINE])
  })

  test('a browser that gave no MAC falls back to the question', async () => {
    const kept = keep()
    kept.set('smd-station-macs', JSON.stringify({ [ID]: MINE }))
    const t = heard('new-browser-id', null)
    t.answering = true
    const st = createStation(fossibotF2400, t, { support: ok, id: ID, persist: false })
    const done = st.connect()
    await vi.advanceTimersByTimeAsync(10)
    expect(asking.value).not.toBeNull()
    asking.value!.answer(false)
    await done
    expect(st.state.value).toBe('idle')
  })

  test('unbinding forgets the MAC and the device here and lets go: the next connect asks again and takes the new MAC', async () => {
    const kept = keep()
    kept.set('smd-station-macs', JSON.stringify({ [ID]: MINE, OTHER: 'AA:BB:CC:DD:EE:FF' }))
    kept.set(`smd-ble-id:${ID}`, 'mine')
    const t = heard('mine', MINE)
    t.answering = true
    const st = createStation(fossibotF2400, t, { support: ok, id: ID, persist: false })
    await st.connect()
    st.unbind()
    expect([st.state.value, st.mac.value]).toEqual(['idle', null])
    expect(JSON.parse(kept.get('smd-station-macs')!)).toEqual({ OTHER: 'AA:BB:CC:DD:EE:FF' })
    expect(kept.has(`smd-ble-id:${ID}`)).toBe(false)
    t.deviceId.mockReturnValue('replacement')
    t.mac.mockReturnValue('1C:DB:D4:18:D8:B2')
    const done = st.connect()
    await vi.advanceTimersByTimeAsync(10)
    asking.value!.answer(true)
    await done
    expect(st.mac.value).toBe('1C:DB:D4:18:D8:B2')
  })
})

describe('sharing the link with BrightEMS', () => {
  test('reads once a minute and lets go of the station between readings; settings every fifth reading', async () => {
    const t = fakeTransport()
    t.answering = true
    const st = createStation(fossibotF2400, t, { support: ok, id: ID })
    st.share.value = true
    await st.connect()
    await vi.advanceTimersByTimeAsync(0)
    expect(t.reads).toEqual(['status', 'settings'])
    expect(t.disconnect).toHaveBeenCalledTimes(1)
    expect(st.state.value).toBe('connected')
    expect(st.status.value?.soc).toBe(41)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(t.reconnect).toHaveBeenCalledTimes(1)
    expect(t.reads).toEqual(['status', 'settings', 'status'])
    expect(t.disconnect).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(4 * 60_000)
    expect(t.reads.filter((k) => k === 'settings')).toHaveLength(2)
    expect(t.reads).toHaveLength(8)
  })

  test('letting go between readings is not a lost link', async () => {
    const t = fakeTransport()
    t.answering = true
    const st = createStation(fossibotF2400, t, { support: ok, id: ID })
    st.share.value = true
    await st.connect()
    await vi.advanceTimersByTimeAsync(0)
    t.drop() // the browser reports the link it was told to close
    expect(st.state.value).toBe('connected')
    await vi.advanceTimersByTimeAsync(59_000)
    expect(t.reconnect).not.toHaveBeenCalled()
  })

  test('a refused connect is tried again 3 s later: the reading comes in and the station stays on line', async () => {
    const t = fakeTransport()
    t.answering = true
    t.reconnect.mockRejectedValueOnce(new Error('GATT Server is disconnected'))
    const st = createStation(fossibotF2400, t, { support: ok, id: ID })
    st.share.value = true
    await st.connect()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(t.reconnect).toHaveBeenCalledTimes(1)
    expect(st.state.value).toBe('connected')
    await vi.advanceTimersByTimeAsync(3_000)
    expect(t.reconnect).toHaveBeenCalledTimes(2)
    expect(st.state.value).toBe('connected')
    expect(t.reads.filter((k) => k === 'status')).toHaveLength(2)
  })

  test('a station busy with BrightEMS: three tries in the minute, then the numbers are marked old and it tries again next minute', async () => {
    const t = fakeTransport()
    t.answering = true
    const busy = new Error('GATT Server is disconnected')
    t.reconnect.mockRejectedValueOnce(busy).mockRejectedValueOnce(busy).mockRejectedValueOnce(busy)
    const st = createStation(fossibotF2400, t, { support: ok, id: ID })
    st.share.value = true
    await st.connect()
    await vi.advanceTimersByTimeAsync(60_000 + 6_000)
    expect(t.reconnect).toHaveBeenCalledTimes(3)
    expect(st.state.value).toBe('reconnecting')
    expect(st.log.value.join('\n')).toMatch(/BrightEMS/)
    await vi.advanceTimersByTimeAsync(54_000)
    expect(t.reconnect).toHaveBeenCalledTimes(4)
    expect(st.state.value).toBe('connected')
  })

  test('tries that run past the minute skip the next reading instead of running two at once', async () => {
    const t = fakeTransport()
    t.answering = true
    t.reconnect.mockImplementationOnce(() => new Promise((r) => setTimeout(r, 70_000)))
    const st = createStation(fossibotF2400, t, { support: ok, id: ID })
    st.share.value = true
    await st.connect()
    await vi.advanceTimersByTimeAsync(125_000)
    expect(t.reconnect).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(55_000)
    expect(t.reconnect).toHaveBeenCalledTimes(2)
    expect(st.state.value).toBe('connected')
  })

  test('no answer within 8 s is tried again; after three silent tries the reading fails and lets go of the station', async () => {
    const t = fakeTransport()
    t.answering = true
    const st = createStation(fossibotF2400, t, { support: ok, id: ID })
    st.share.value = true
    await st.connect()
    await vi.advanceTimersByTimeAsync(0)
    t.answering = false
    await vi.advanceTimersByTimeAsync(60_000 + 8_000 + 3_000 + 8_000 + 3_000 + 7_000)
    expect(st.state.value).toBe('connected')
    expect(t.reads.filter((k) => k === 'status')).toHaveLength(4)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(st.state.value).toBe('reconnecting')
    expect(t.disconnect).toHaveBeenCalledTimes(4)
  })

  test('turning sharing off connects again and goes back to reading every 3 s', async () => {
    const t = fakeTransport()
    t.answering = true
    const st = createStation(fossibotF2400, t, { support: ok, id: ID })
    st.share.value = true
    await st.connect()
    await vi.advanceTimersByTimeAsync(0)
    st.share.value = false
    await vi.advanceTimersByTimeAsync(1_000)
    expect(t.reconnect).toHaveBeenCalledTimes(1)
    expect(st.state.value).toBe('connected')
    const reads = t.reads.length
    await vi.advanceTimersByTimeAsync(9_000)
    expect(t.reads.length).toBe(reads + 3)
  })

  test('the choice is kept per station', async () => {
    const kept = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) })
    const st = createStation(fossibotF2400, fakeTransport(), { support: ok, id: 'A' })
    expect(st.share.value).toBe(false)
    st.share.value = true
    await vi.advanceTimersByTimeAsync(0)
    expect(createStation(fossibotF2400, fakeTransport(), { support: ok, id: 'A' }).share.value).toBe(true)
    expect(createStation(fossibotF2400, fakeTransport(), { support: ok, id: 'B' }).share.value).toBe(false)
  })

  test('set before the station was ever connected, the choice is kept under the name it connects with', async () => {
    const kept = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) })
    const t = fakeTransport()
    t.answering = true
    const st = createStation(fossibotF2400, t, { support: ok, bind: () => null })
    st.share.value = true
    await vi.advanceTimersByTimeAsync(0)
    await st.connect()
    st.disconnect()
    expect(createStation(fossibotF2400, fakeTransport(), { support: ok, id: ID }).share.value).toBe(true)
  })
})

describe('explainConnectError', () => {
  const err = (message: string, name: string) => new DOMException(message, name)
  test('closed picker is not an error', () => {
    expect(explainConnectError(err('User cancelled the requestDevice() chooser.', 'NotFoundError'))).toBeNull()
  })
  test('no Bluetooth adapter is explained, not swallowed', () => {
    expect(explainConnectError(err('Bluetooth adapter not available.', 'NotFoundError'))).toMatch(/немає Bluetooth/)
  })
  test('denied scan permission is explained', () => {
    expect(explainConnectError(err('User denied the browser permission to scan for Bluetooth devices.', 'NotFoundError'))).toMatch(/дозвол/)
  })
  test('station not answering points at the station app', () => {
    expect(explainConnectError(err('GATT Server is disconnected. Cannot perform GATT operations.', 'NetworkError'))).toMatch(/Станція не відповіла\. Закрийте застосунок станції, підійдіть ближче/)
  })
  test('a cancelled pairing or a timeout is a station that did not answer, not a closed picker', () => {
    expect(explainConnectError(err('Authentication canceled.', 'NetworkError'))).toMatch(/Станція не відповіла\. Закрийте застосунок станції, підійдіть ближче/)
    expect(explainConnectError(err('Timeout 15 s', 'TimeoutError'))).toMatch(/Станція не відповіла\. Закрийте застосунок станції, підійдіть ближче/)
  })
  test('anything else keeps the browser text', () => {
    expect(explainConnectError(new Error('boom'))).toMatch(/boom/)
  })
})

describe('bluetoothSupport', () => {
  test('plain http is reported as insecure', () => {
    vi.stubGlobal('isSecureContext', false)
    vi.stubGlobal('navigator', {})
    expect(bluetoothSupport()).toBe('insecure')
  })
  test('https browser without the API is reported as no-api', () => {
    vi.stubGlobal('isSecureContext', true)
    vi.stubGlobal('navigator', {})
    expect(bluetoothSupport()).toBe('no-api')
  })
  test('https browser with the API is ok', () => {
    vi.stubGlobal('isSecureContext', true)
    vi.stubGlobal('navigator', { bluetooth: {} })
    expect(bluetoothSupport()).toBe('ok')
  })
})

describe('from the cloud', () => {
  const minute = (t: number, soc = 41): Point => ({ t, soc, inW: 0, outW: 170, grid: false })
  const doc = (t: number, soc = 410): Live => ({ t, s: regsFrom({ 56: soc, 59: 170 }), c: regsFrom({ 66: 100, 67: 1000 }), p: minute(t - 60_000, soc / 10) })

  test('an idle station takes the cloud’s minute: decoded status, its time, from the cloud, live', async () => {
    const st = createStation(fossibotF2400, fakeTransport(), { support: ok, id: ID })
    const now = Date.now()
    st.feed(doc(now))
    expect(st.status.value?.soc).toBe(41)
    expect(st.settings.value?.chargeLimit).toBe(100)
    expect(st.lastUpdate.value).toBe(now)
    expect(st.source.value).toBe('cloud')
    expect(st.live.value).toBe(true)
    expect(st.state.value).toBe('idle')
  })

  test('a minute read here before the cloud’s newer ones (the link came back) goes in its place, not after them', async () => {
    const t = fakeTransport()
    t.answering = true
    const st = createStation(fossibotF2400, t, { support: ok, id: ID })
    await st.connect()
    await vi.advanceTimersByTimeAsync(30_000) // readings in 12:00, the minute not finished
    st.disconnect()
    for (let m = 2; m <= 5; m++) {
      vi.setSystemTime(new Date(2026, 10, 30, 12, m, 30)) // the phone has the station: its minutes come from the cloud
      st.feed(doc(Date.now()))
    }
    await st.connect() // the first reading here finishes 12:00
    await vi.advanceTimersByTimeAsync(3000)
    const ts = st.history.value.map((p) => p.t)
    expect(ts.length).toBeGreaterThan(4)
    expect(ts).toEqual([...ts].sort((a, b) => a - b))
  })

  test('cloud data older than 3 min is not live; an old document shows as last seen at once', async () => {
    const st = createStation(fossibotF2400, fakeTransport(), { support: ok, id: ID })
    st.feed(doc(Date.now()))
    await vi.advanceTimersByTimeAsync(3 * 60_000 - 1000)
    expect(st.live.value).toBe(true)
    await vi.advanceTimersByTimeAsync(2000)
    expect(st.live.value).toBe(false)
    const old = createStation(fossibotF2400, fakeTransport(), { support: ok, id: ID })
    old.feed(doc(Date.now() - 10 * 60_000))
    expect([old.status.value?.soc, old.live.value]).toEqual([41, false])
  })

  test('a station on Bluetooth here ignores the cloud — its own live document comes back to it', async () => {
    const t = fakeTransport()
    const st = createStation(fossibotF2400, t, { support: ok, id: ID })
    await st.connect()
    t.emit(statusFrame())
    st.feed(doc(Date.now() + 1000, 990))
    expect(st.status.value?.soc).toBe(41)
    expect(st.source.value).toBe('ble')
    expect(st.history.value).toEqual([])
  })

  test('a minute from the cloud goes into history here and nowhere else (no pushPoint, no pushLive, no raw)', async () => {
    const st = createStation(fossibotF2400, fakeTransport(), { support: ok, id: ID })
    const now = Date.now()
    st.feed(doc(now))
    st.feed({ ...doc(now + 1000), p: minute(now - 60_000) }) // the same minute again: not doubled
    await vi.advanceTimersByTimeAsync(0)
    expect(st.history.value).toEqual([minute(now - 60_000)])
    expect(storage.saved.at(-1)).toEqual([minute(now - 60_000)])
    expect([pushed, lived, storage.raw]).toEqual([[], [], []])
    st.feed(doc(now - 5000)) // older than what it has: nothing
    expect(st.lastUpdate.value).toBe(now + 1000)
  })
})
