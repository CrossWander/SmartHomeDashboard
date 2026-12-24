// The schedule with the charge of every station of the house, recounted each minute: for every card that shows it.
import { computed } from 'vue'
import { batteryOf, houseForecast, type Battery } from '../devices/core/hourly'
import { useNow } from '../devices/core/overview'
import { useSchedule } from '../devices/core/schedule'
import type { Station } from '../devices/core/station'

// A station read once a minute, not held (a background tab's timers wake once a minute), lands a minute or two off.
const NEAR = [0, -1, 1, -2, 2].map((k) => k * 60_000)

export function useHouseForecast(stations: () => Station[]) {
  const { days } = useSchedule()
  const now = useNow(60_000)
  const batteries = computed(() => stations().map((st) => batteryOf(st, now.value, days.value)).filter((b): b is Battery => b !== null))
  // The house's charge at a past minute, from the stations' recorded minutes; null when none of them was recorded then.
  const recorded = computed(() => {
    const maps = stations().map((st) => ({ cap: st.driver.capacityWh, soc: new Map(st.history.value.map((p) => [p.t, p.soc])) }))
    return (t: number) => {
      let wh = 0
      let cap = 0
      for (const m of maps) {
        const s = NEAR.map((d) => m.soc.get(t + d)).find((v) => v !== undefined)
        if (s !== undefined) (wh += s * m.cap), (cap += m.cap)
      }
      return cap ? Math.round(wh / cap) : null
    }
  })
  const f = computed(() => {
    const live = stations().filter((st) => st.status.value && st.live.value)
    const lightNow = live.length ? live.some((st) => st.status.value!.gridHz > 0) : null
    return houseForecast(days.value, now.value, lightNow, batteries.value, recorded.value)
  })
  /** The lowest charge a station stops at, %; null with none to count. */
  const limit = computed(() => (batteries.value.length ? Math.min(...batteries.value.map((b) => b.dischargeLimit)) : null))
  return { now, batteries, f, limit }
}
