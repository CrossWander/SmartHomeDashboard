import { computed, ref, type Ref } from 'vue'

// The station's name as the user set it. The station itself tells only its Bluetooth name ("POWER-0084"),
// not the model, so the model is the default. Kept per Bluetooth name, so a second station has its own.
const KEY = 'smd-station-names'
const version = ref(0) // localStorage is not reactive: bumped on every write

// last: the station connected last, from before stations had a list; only read to start the list.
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
/** ble: null for a new station not yet connected. */
export function stationName(ble: string | null, model: string): string {
  void version.value
  return (ble && read().names?.[ble]) || model
}

/** An empty name goes back to the model. */
export function setStationName(ble: string | null, name: string) {
  if (!ble) return
  const s = read()
  write({ ...s, names: { ...s.names, [ble]: name.trim() } })
}

export const lastStation = () => read().last ?? null

/** The name for the pages, and to set from the settings; deviceName: the station's Bluetooth name. */
export function useStationName(deviceName: Ref<string | null>, model: string) {
  return computed({ get: () => stationName(deviceName.value, model), set: (v: string) => setStationName(deviceName.value, v) })
}
