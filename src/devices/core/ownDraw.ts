import { ref, watch, type Ref } from 'vue'
import { forecastDraw } from './energy'
import type { Station } from './station'
import type { Reading } from './types'

// What a station spends on itself with its sockets off, learned from its own readings: «Без розеток вистачило б до …»
// needs it, and no spec or review gives it. Kept per model (driver id): the same hardware spends the same.
const KEY = (driver: string) => `smd-own-no-sockets-${driver}`
const MAX = 120 // samples, one a minute at most: the last two hours of running without sockets
const ENOUGH = 10 // ten minutes of it before the number is shown
const MIN = 60_000

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]

/** The learned draw, W; null until there are ten minutes of it. The middle, so one jumpy forecast does not move it. */
export const learned = (samples: number[]) => (samples.length >= ENOUGH ? Math.round(median(samples)) : null)

const stores = new Map<string, Ref<number[]>>()
export function ownSamples(driver: string): Ref<number[]> {
  let r = stores.get(driver)
  if (!r) {
    let saved: unknown = null
    try {
      saved = JSON.parse(localStorage.getItem(KEY(driver)) ?? 'null')
    } catch {
      /* none */
    }
    r = ref(Array.isArray(saved) ? saved.filter((x): x is number => typeof x === 'number') : [])
    stores.set(driver, r)
  }
  return r
}

/** One sample: what the station spends itself now (forecastDraw), only with its sockets off and on the battery. */
export function sampleOf(s: Reading, capacityWh: number, socketsOn: boolean | undefined): number | null {
  return socketsOn === false ? (forecastDraw(s, capacityWh)?.lossW ?? null) : null
}

/** Records a sample a minute at most from the station's readings while it is connected. */
export function watchOwnDraw(st: Station) {
  const samples = ownSamples(st.driver.id)
  let last = -Infinity
  watch(st.status, (s) => {
    const now = Date.now()
    if (!s || st.state.value !== 'connected' || now - last < MIN) return
    const w = sampleOf(s, st.driver.capacityWh, st.driver.acOn?.(s))
    if (w === null) return
    last = now
    samples.value = [...samples.value, w].slice(-MAX)
    localStorage.setItem(KEY(st.driver.id), JSON.stringify(samples.value))
  })
}
