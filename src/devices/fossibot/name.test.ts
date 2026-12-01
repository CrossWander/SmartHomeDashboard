import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { DEFAULT_NAME, rememberStation, setStationName, stationName } from './name'

let saved: Record<string, string>
beforeEach(() => {
  saved = {}
  vi.stubGlobal('localStorage', { getItem: (k: string) => saved[k] ?? null, setItem: (k: string, v: string) => (saved[k] = v) })
})
afterEach(() => vi.unstubAllGlobals())

describe('station name', () => {
  test('the model until the user names it; an emptied name goes back to it', () => {
    expect(stationName('POWER-0084')).toBe(DEFAULT_NAME)
    setStationName('POWER-0084', '  Вітальня ')
    expect(stationName('POWER-0084')).toBe('Вітальня')
    setStationName('POWER-0084', ' ')
    expect(stationName('POWER-0084')).toBe(DEFAULT_NAME)
  })

  test('per Bluetooth name: another station keeps its own', () => {
    setStationName('POWER-0084', 'Вітальня')
    expect(stationName('POWER-7E83')).toBe(DEFAULT_NAME)
  })

  test('after a reload, before the station is connected again, the last one’s name', () => {
    rememberStation('POWER-0084')
    setStationName('POWER-0084', 'Вітальня')
    expect(stationName(null)).toBe('Вітальня')
  })

  test('a broken stored value is the model name, not an error', () => {
    saved['smd-station-names'] = '{oops'
    expect(stationName('POWER-0084')).toBe(DEFAULT_NAME)
  })
})
