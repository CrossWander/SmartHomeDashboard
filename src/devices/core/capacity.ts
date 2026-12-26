// The battery's full capacity as the station counts it (FOSSiBOT input 54), a value a day per station, kept for good:
// the wear the station itself sees, over months, next to the cycles the site counts.
import { watch } from 'vue'
import { stamp } from './history'
import type { Station } from './station'
import { locale } from '../../i18n/lang'
import { num, tr } from '../../i18n/tr'

/** rated: the capacity on the label, Ah (null until the settings were read); days in time order. */
export type CapacityLog = { rated: number | null; days: { day: string; ah: number }[] }

const KEY = (id: string) => `smd-battery-capacity:${id}`

export function capacityLog(id: string): CapacityLog {
  try {
    const v = JSON.parse(localStorage.getItem(KEY(id)) ?? 'null')
    const days = Object.entries(v?.days ?? {}).filter(([day, ah]) => /^\d{4}-\d\d-\d\d$/.test(day) && Number.isFinite(ah)) as [string, number][]
    return {
      rated: Number.isFinite(v?.rated) ? v.rated : null,
      days: days.sort(([a], [b]) => (a < b ? -1 : 1)).map(([day, ah]) => ({ day, ah })),
    }
  } catch {
    return { rated: null, days: [] }
  }
}

/** Today's value, the day's latest; written only when it changes, so every minute costs nothing. */
export function recordCapacity(id: string, t: number, ah: number, rated: number | null) {
  const log = capacityLog(id)
  const day = stamp(t).slice(0, 10)
  if (log.days.find((d) => d.day === day)?.ah === ah && (rated === null || rated === log.rated)) return
  const days = Object.fromEntries(log.days.map((d) => [d.day, d.ah]))
  try {
    localStorage.setItem(KEY(id), JSON.stringify({ rated: rated ?? log.rated, days: { ...days, [day]: ah } }))
  } catch {
    // Storage off or full: not kept, but reading the station must not fail over it.
  }
}

/** Records the capacity on every reading of the station; the rated one once its settings are read. */
export function watchCapacity(st: Station) {
  watch(st.status, (s) => {
    const id = st.id.value
    if (s?.fullAh && id) recordCapacity(id, Date.now(), s.fullAh, st.settings.value?.battery?.ah ?? null)
  })
}

export function dropCapacity(id: string) {
  try {
    localStorage.removeItem(KEY(id))
  } catch {
    // nothing kept anyway
  }
}

const DATE = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' })
const date = (day: string) => {
  const [y, m, d] = day.split('-').map(Number)
  return DATE.format(new Date(y, m - 1, d))
}

/** «Ємність» on «Енергія → Батарея»: now, its share of the rated capacity, and the first day recorded if it differs. */
export function capacityTile(log: CapacityLog): { v: string; n: string } | null {
  const first = log.days[0]
  const last = log.days.at(-1)
  if (!first || !last) return null
  const since = first.ah === last.ah ? tr`записується з ${date(first.day)}` : tr`${date(first.day)} було ${num(first.ah)}`
  return { v: tr`${num(last.ah)} А·год`, n: [log.rated && tr`${Math.round((last.ah / log.rated) * 100)} % паспортної`, since].filter(Boolean).join(' · ') }
}
