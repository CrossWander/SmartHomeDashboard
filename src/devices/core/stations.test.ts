import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { Point } from './history'
import type { Live } from './cloud/cloud'
import { regsFrom } from '../fossibot/fixtures'

// The station list with a fake brand: each new link connects to whatever Bluetooth name the test sets.
const fake = vi.hoisted(() => ({
  next: 'POWER-0084',
  loads: [] as [string, boolean][],
  dropped: [] as string[],
  live: null as null | ((id: string, l: Live) => void), // what stations.ts gave the cloud for live documents
}))
vi.mock('./cloud/cloud', () => ({ pushPoint: () => {}, pushLive: () => {}, onLive: (h: (id: string, l: Live) => void) => (fake.live = h) }))
vi.mock('../drivers', async () => {
  const { fossibotF2400 } = await vi.importActual<typeof import('../fossibot/driver')>('../fossibot/driver')
  const transport = () => ({
    connect: async () => fake.next,
    reconnect: async () => {},
    read: async () => {},
    onData: () => {},
    onDisconnect: () => {},
    disconnect: () => {},
  })
  return { DRIVERS: [{ ...fossibotF2400, support: () => 'ok', transport, demo: undefined }] }
})
vi.mock('./history', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./history')>()),
  loadHistory: async (id: string, adopt = false): Promise<Point[]> => (fake.loads.push([id, adopt]), []),
  saveHistory: async () => {},
  saveRaw: async () => {},
  dropStationData: async (id: string) => void fake.dropped.push(id),
}))

let saved: Map<string, string>
beforeEach(() => {
  vi.resetModules()
  saved = new Map()
  fake.next = 'POWER-0084'
  fake.loads = []
  fake.dropped = []
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => saved.get(k) ?? null,
    setItem: (k: string, v: string) => void saved.set(k, v),
    removeItem: (k: string) => void saved.delete(k),
  })
})
afterEach(() => vi.unstubAllGlobals())

const registry = async () => (await import('./stations')).useStations()
const ids = (r: Awaited<ReturnType<typeof registry>>) => r.list.value.map((s) => s.id.value)

test('first visit after the update: the list starts from the station connected before, which takes the old stored data', async () => {
  saved.set('smd-station-names', JSON.stringify({ last: 'POWER-0084', names: {} }))
  const r = await registry()
  expect(ids(r)).toEqual(['POWER-0084'])
  expect(r.current.value.id.value).toBe('POWER-0084')
  expect(fake.loads).toEqual([['POWER-0084', true]])
  expect(JSON.parse(saved.get('smd-stations')!)).toEqual([{ id: 'POWER-0084', driver: 'fossibot-f2400' }])
})

test('no station yet: the page shows a new one, and connecting it puts it in the list', async () => {
  const r = await registry()
  expect(ids(r)).toEqual([])
  expect(r.current.value.id.value).toBeNull()
  await r.current.value.connect()
  expect(ids(r)).toEqual(['POWER-0084'])
  expect(JSON.parse(saved.get('smd-stations')!)).toEqual([{ id: 'POWER-0084', driver: 'fossibot-f2400' }])
})

test('a device with no station stores no list: an empty one would go to the account over a station device’s own', async () => {
  await registry()
  expect(saved.has('smd-stations')).toBe(false)
})

test('adding a station: the one picked in the browser list joins the list and is shown; it does not take the old data', async () => {
  saved.set('smd-stations', JSON.stringify([{ id: 'A', driver: 'fossibot-f2400' }]))
  const r = await registry()
  fake.next = 'B'
  expect(await r.add()).toBeNull()
  expect(ids(r)).toEqual(['A', 'B'])
  expect(r.current.value.id.value).toBe('B')
  expect(fake.loads).toEqual([['A', true], ['B', false]])
})

test('adding a station already in the list is refused and changes nothing', async () => {
  saved.set('smd-stations', JSON.stringify([{ id: 'A', driver: 'fossibot-f2400' }]))
  const r = await registry()
  fake.next = 'A'
  expect(await r.add()).toMatch(/A.*вже/)
  expect(ids(r)).toEqual(['A'])
})

test('the station shown is remembered between visits', async () => {
  saved.set('smd-stations', JSON.stringify([{ id: 'A', driver: 'fossibot-f2400' }, { id: 'B', driver: 'fossibot-f2400' }]))
  const r = await registry()
  expect(r.current.value.id.value).toBe('A')
  r.select(r.list.value[1])
  expect(r.current.value.id.value).toBe('B')
  vi.resetModules()
  expect((await registry()).current.value.id.value).toBe('B')
})

test('removing a station forgets it and its data; with none left the page shows a new one', async () => {
  saved.set('smd-stations', JSON.stringify([{ id: 'A', driver: 'fossibot-f2400' }]))
  saved.set('smd-battery-wear:A', '{}')
  const r = await registry()
  r.remove(r.list.value[0])
  expect(ids(r)).toEqual([])
  expect(fake.dropped).toEqual(['A'])
  expect(saved.has('smd-battery-wear:A')).toBe(false)
  expect(r.current.value.id.value).toBeNull()
  expect(JSON.parse(saved.get('smd-stations')!)).toEqual([])
})

test('the page is drawn anew only when the station shown changes, not when a new station gets its name', async () => {
  const r = await registry()
  const key = r.currentKey.value
  await r.current.value.connect()
  expect(r.currentKey.value).toBe(key)
})

test('a live document from the cloud finds its station by id; an unknown one is ignored', async () => {
  saved.set('smd-stations', JSON.stringify([{ id: 'POWER-0084', driver: 'fossibot-f2400' }]))
  const r = await registry()
  const l: Live = { t: Date.now(), s: regsFrom({ 56: 410 }), c: null, p: { t: Date.now() - 60_000, soc: 41, inW: 0, outW: 0 } }
  fake.live!('POWER-9999', l)
  fake.live!('POWER-0084', l)
  expect(r.list.value[0].status.value?.soc).toBe(41)
  expect(r.list.value[0].source.value).toBe('cloud')
})
