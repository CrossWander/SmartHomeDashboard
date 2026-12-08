import { ref, watch, type Ref } from 'vue'
import { forecastDraw } from './energy'
import type { Outage } from './history'
import type { Station } from './station'
import type { Reading } from './types'

// What a station spends on itself, learned from its own readings, apart for its sockets on and off (the sockets'
// inverter is most of it): «Без розеток вистачило б до …» and the charge forecast of «Світло і заряд по годинах» need
// it, and no spec or review gives it. Kept per model (driver id): the same hardware spends the same.
const KEY = (driver: string, sockets: boolean) => `smd-own-${sockets ? '' : 'no-'}sockets-${driver}`
const MAX = 120 // samples, one a minute at most: the last two hours of running so
const ENOUGH = 10 // ten minutes of it before the number is shown
const MIN = 60_000

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]

/** The learned draw, W; null until there are ten minutes of it. The middle, so one jumpy forecast does not move it. */
export const learned = (samples: number[]) => (samples.length >= ENOUGH ? Math.round(median(samples)) : null)

const stores = new Map<string, Ref<number[]>>()
export function ownSamples(driver: string, sockets: boolean): Ref<number[]> {
  const key = KEY(driver, sockets)
  let r = stores.get(key)
  if (!r) {
    let saved: unknown = null
    try {
      saved = JSON.parse(localStorage.getItem(key) ?? 'null')
    } catch {
      /* none */
    }
    r = ref(Array.isArray(saved) ? saved.filter((x): x is number => typeof x === 'number') : [])
    stores.set(key, r)
  }
  return r
}

/** One sample: what the station spends itself now (forecastDraw), only while it runs from the battery. */
export function sampleOf(s: Reading, capacityWh: number): number | null {
  return forecastDraw(s, capacityWh)?.lossW ?? null
}

/** Records a sample a minute at most from the station's readings while it is connected and tells its sockets. */
export function watchOwnDraw(st: Station) {
  let last = -Infinity
  watch(st.status, (s) => {
    const now = Date.now()
    if (!s || st.state.value !== 'connected' || now - last < MIN) return
    const sockets = st.driver.acOn?.(s)
    const w = sockets === undefined ? null : sampleOf(s, st.driver.capacityWh)
    if (w === null) return
    last = now
    const samples = ownSamples(st.driver.id, sockets!)
    samples.value = [...samples.value, w].slice(-MAX)
    localStorage.setItem(KEY(st.driver.id, sockets!), JSON.stringify(samples.value))
  })
}

/**
 * What the station spends itself, W: now, when it runs from the battery; else what was learned with its sockets as they
 * are; else the average of the last outage counted (`outages`, newest first); null when none of these is known yet.
 */
export function ownNow(s: Reading, capacityWh: number, driver: string, sockets: boolean | undefined, past: Outage[]): number | null {
  const now = sampleOf(s, capacityWh)
  if (now !== null) return now
  const l = sockets === undefined ? null : learned(ownSamples(driver, sockets).value)
  if (l !== null) return l
  const o = past.find((x) => x.ownKWh !== null && x.minutes > 0)
  return o ? Math.round((o.ownKWh! * 60_000) / o.minutes) : null
}
