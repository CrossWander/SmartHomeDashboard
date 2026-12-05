import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { lastStation, setStationName, stationName } from './name'

const MODEL = 'FOSSiBOT F2400'

let saved: Record<string, string>
beforeEach(() => {
  saved = {}
  vi.stubGlobal('localStorage', { getItem: (k: string) => saved[k] ?? null, setItem: (k: string, v: string) => (saved[k] = v) })
})
afterEach(() => vi.unstubAllGlobals())

describe('station name', () => {
  test('the model until the user names it; an emptied name goes back to it', () => {
    expect(stationName('POWER-0084', MODEL)).toBe(MODEL)
    setStationName('POWER-0084', '  Вітальня ')
    expect(stationName('POWER-0084', MODEL)).toBe('Вітальня')
    setStationName('POWER-0084', ' ')
    expect(stationName('POWER-0084', MODEL)).toBe(MODEL)
  })

  test('per Bluetooth name: another station keeps its own', () => {
    setStationName('POWER-0084', 'Вітальня')
    expect(stationName('POWER-7E83', MODEL)).toBe(MODEL)
  })

  test('a new station, not yet connected, is its model — not the last station’s name', () => {
    saved['smd-station-names'] = JSON.stringify({ last: 'POWER-0084', names: { 'POWER-0084': 'Вітальня' } })
    expect(stationName(null, MODEL)).toBe(MODEL)
  })

  test('the station connected last before stations had a list, to start the list from', () => {
    expect(lastStation()).toBeNull()
    saved['smd-station-names'] = JSON.stringify({ last: 'POWER-0084', names: {} })
    expect(lastStation()).toBe('POWER-0084')
  })

  test('a broken stored value is the model name, not an error', () => {
    saved['smd-station-names'] = '{oops'
    expect(stationName('POWER-0084', MODEL)).toBe(MODEL)
  })
})
