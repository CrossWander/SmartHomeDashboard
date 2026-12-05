import { ref } from 'vue'
import { parseClock, rememberReturn, restoreReturn } from './runway'

// The user's "power by schedule at HH:MM", typed in on the runway card and read by the header badge,
// the charge bar and the charge tile. Kept in localStorage, so it survives a reload until it passes.
const KEY = 'smd-return'
const version = ref(0) // localStorage is not reactive: bumped on every write

/** "HH:MM", or '' when unset or already passed. */
export function returnClock(nowMs: number): string {
  void version.value
  return restoreReturn(localStorage.getItem(KEY), nowMs)
}

/** The moment the power is due back, or null. */
export function returnMoment(nowMs: number): Date | null {
  const hhmm = returnClock(nowMs)
  return hhmm ? parseClock(hhmm, nowMs) : null
}

export function setReturnClock(hhmm: string, nowMs: number) {
  localStorage.setItem(KEY, rememberReturn(hhmm, nowMs))
  version.value++
}
