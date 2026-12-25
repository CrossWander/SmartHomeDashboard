import { ref } from 'vue'
import { clock, parseClock, rememberReturn, restoreReturn } from './runway'
import { scheduledReturn, useSchedule } from './schedule'

// "Power by schedule at HH:MM": typed in on the runway card, or, while nothing is typed, taken from the DTEK
// schedule of the queue set in «Налаштування» (schedule.ts). Read by the header badge, the charge bar and the
// charge tile. The typed time is kept in localStorage, so it survives a reload until it passes; an outage off the
// schedule asks for it on the schedule's card too (ReturnAsk.vue), and the forecast counts to it (hourly.ts).
const KEY = 'smd-return'
const version = ref(0) // localStorage is not reactive: bumped on every write

const typed = (nowMs: number) => {
  void version.value
  return restoreReturn(localStorage.getItem(KEY), nowMs)
}
const fromSchedule = (nowMs: number) => scheduledReturn(useSchedule().days.value, nowMs)

/** "HH:MM", or '' when nothing is typed and the schedule does not say. */
export function returnClock(nowMs: number): string {
  const t = typed(nowMs)
  if (t) return t
  const s = fromSchedule(nowMs)
  return s ? clock(s) : ''
}

/** The moment typed in, or null. */
export function promisedReturn(nowMs: number): Date | null {
  const hhmm = typed(nowMs)
  return hhmm ? parseClock(hhmm, nowMs) : null
}

/** The moment the power is due back, or null. */
export const returnMoment = (nowMs: number): Date | null => promisedReturn(nowMs) ?? fromSchedule(nowMs)

/** The time shown comes from the schedule, not typed in. */
export const returnIsScheduled = (nowMs: number) => !typed(nowMs) && fromSchedule(nowMs) !== null

export function setReturnClock(hhmm: string, nowMs: number) {
  localStorage.setItem(KEY, rememberReturn(hhmm, nowMs))
  version.value++
}
