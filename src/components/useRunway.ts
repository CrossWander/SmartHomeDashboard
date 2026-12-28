// What the runway card, the «Потоки енергії» card and the dial say: how long the charge lasts, whether it reaches the
// power return the user typed in, and what the station runs from. One place, so they never count differently.
import { computed, ref, watch } from 'vue'
import { returnClock, returnIsScheduled, returnMoment, setReturnClock } from '../devices/core/powerReturn'
import { useSchedule } from '../devices/core/schedule'
import { clock, dayClock, formatDuration, headline, runwayOf, vsPowerReturn } from '../devices/core/runway'
import { when } from '../devices/core/scenarios'
import { steadyOutW, type BatteryDraw } from '../devices/core/energy'
import { flowOf } from '../devices/fossibot/flow'
import type { Status } from '../devices/fossibot/protocol'
import { tr } from '../i18n/tr'

const LONG = 48 * 60

// stale: the link is down, so `status` is what the station said at `asOf`, not now. limit: the charge limit, %.
// instant: the battery draw now; what the station spends itself comes off the load advice.
export function useRunway(p: { status: Status; stale?: boolean; asOf?: number | null; limit?: number; instant?: BatteryDraw | null }) {
  // The clock the schedule's time is read at, moved on with every reading: a computed with Date.now() alone would keep
  // the return of an outage that is over, into the next one.
  const clockNow = ref(Date.now())
  const returnAt = computed({ get: () => returnClock(clockNow.value), set: (v: string) => setReturnClock(v, Date.now()) })
  // Power came back at the given time while the page was open: clear it for the next outage.
  watch(
    () => p.status,
    () => {
      clockNow.value = Date.now()
      if (returnAt.value && !returnClock(Date.now())) returnAt.value = ''
    },
  )
  // Counted from the moment the reading was taken; recomputed on every frame.
  const at = computed(() => p.asOf ?? Date.now())
  const runway = computed(() => runwayOf(p.status, at.value))
  const head = computed(() => headline(runway.value, at.value, p.limit))
  // "післязавтра 02:35" is set as a smaller word above the time: at 84 px it would not fit on one line.
  const big = computed(() => {
    const m = head.value?.value.match(/^(.+) (\d\d:\d\d)$/)
    return m ? { day: m[1], time: m[2] } : { day: '', time: head.value?.value ?? '' }
  })
  // With the grid on the light is already here: there is nothing to ask.
  const grid = computed(() => p.status.gridHz > 0)
  const vs = computed(() => {
    const r = runway.value
    const now = Date.now()
    const moment = returnMoment(now)
    if (p.stale || r.kind !== 'discharging' || !moment) return null
    return { ...vsPowerReturn(r.minutesLeft, steadyOutW(p.status), now, moment, p.instant?.lossW), when: dayClock(moment, now) }
  })
  // The line under the answer; lost: the numbers are old.
  const sub = computed(() => {
    const r = runway.value
    const s = p.status
    if (p.stale && p.asOf) {
      const today = new Date(p.asOf).toDateString() === new Date().toDateString()
      return { lost: true, text: today ? tr`Зв’язку зі станцією немає — це дані на ${clock(new Date(p.asOf))}.` : tr`Зв’язку зі станцією немає — це дані, отримані ${when(p.asOf, Date.now())}.` }
    }
    if (r.kind === 'discharging') return { lost: false, text: r.minutesLeft <= LONG ? tr`ще ${formatDuration(r.minutesLeft)}, якщо споживання не зміниться` : tr`Якщо споживання не зміниться` }
    if (r.kind === 'charging')
      return { lost: false, text: r.balancing ? tr`ще ~${formatDuration(r.minutesToFull)}, бере ${s.inTotal} W` : tr`ще ${formatDuration(r.minutesToFull)}, заряджання ${s.inTotal} W` }
    if (grid.value) return { lost: false, text: tr`Мережа є — прилади живляться від мережі.` }
    if (s.outTotal) return { lost: false, text: tr`Вхід покриває споживання — батарея не розряджається.` }
    return { lost: false, text: tr`Станція нічого не віддає й не заряджається.` }
  })
  // The queue whose schedule gave the time, while nothing is typed: the field says where it came from.
  const scheduled = computed(() => (returnIsScheduled(clockNow.value) ? useSchedule().queue.value : ''))
  const state = computed(() => {
    const f = flowOf(p.status, p.limit)
    if (p.stale) return { text: tr`Немає зв’язку`, tone: 'muted' }
    // Says the same as the heading: a few watts from the battery are still «Від батареї», and the sun carrying the load is not «Без навантаження».
    if (f.net < -4 || runway.value.kind === 'discharging') return { text: tr`Від батареї`, tone: 'warn' }
    if (f.net > 4) return { text: p.status.balancing ? tr`Вирівнює комірки` : tr`Заряджається`, tone: 'info' }
    if (f.grid.on) return { text: tr`Від мережі`, tone: 'ok' }
    return f.solar.on && f.outW > 0 ? { text: tr`Від сонця`, tone: 'ok' } : { text: tr`Без навантаження`, tone: 'muted' }
  })
  return { returnAt, runway, head, big, grid, vs, sub, scheduled, state }
}
