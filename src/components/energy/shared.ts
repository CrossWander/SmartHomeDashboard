// What the cards of «Енергія» share: a clock that moves once a minute and the way they write figures and days.
import { onMounted, onUnmounted, ref } from 'vue'
import { day } from '../OutagesCard.vue'
import './energy.css'

/** Now, moved once a minute: the figures are counted from minutes. */
export function useMinute() {
  const now = ref(Date.now())
  let tick = 0
  onMounted(() => (tick = window.setInterval(() => (now.value = Date.now()), 60_000)))
  onUnmounted(() => clearInterval(tick))
  return now
}

export const num = (v: number, digits = 2) => v.toFixed(digits).replace('.', ',')
export const kwh = (v: number) => `${num(v)} kWh`
/** «Сьогодні», «Учора», «Пн, 8 груд.»: the day of a moment, capitalised. */
export function dayName(t: number, now: number) {
  const w = day(t, now)
  return w[0].toUpperCase() + w.slice(1)
}
