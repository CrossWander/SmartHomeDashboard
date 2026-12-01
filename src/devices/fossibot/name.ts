import { computed, ref, type Ref } from 'vue'

// The station's name as the user set it. The station itself tells only its Bluetooth name ("POWER-0084"),
// not the model, so the model is the default. Kept per Bluetooth name, so a second station has its own.
export const DEFAULT_NAME = 'FOSSiBOT F2400'
const KEY = 'smd-station-names'
const version = ref(0) // localStorage is not reactive: bumped on every write

type Saved = { last?: string; names?: Record<string, string> }
function read(): Saved {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return v && typeof v === 'object' ? v : {}
  } catch {
    return {}
  }
}
function write(s: Saved) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    // Storage off or full: the name is not kept, but connecting must not fail over it.
  }
  version.value++
}
// Before the station is connected again after a reload its Bluetooth name is not known: the last one's.
const keyOf = (ble: string | null, s: Saved) => ble ?? s.last ?? ''

export function stationName(ble: string | null): string {
  void version.value
  const s = read()
  return s.names?.[keyOf(ble, s)] || DEFAULT_NAME
}

export function setStationName(ble: string | null, name: string) {
  const s = read()
  const names = { ...s.names, [keyOf(ble, s)]: name.trim() }
  write({ ...s, names })
}

export function rememberStation(ble: string) {
  write({ ...read(), last: ble })
}

/** The name for the pages, and to set from the settings; deviceName: the station's Bluetooth name. */
export function useStationName(deviceName: Ref<string | null>) {
  return computed({ get: () => stationName(deviceName.value), set: (v: string) => setStationName(deviceName.value, v) })
}
