// «Вартість зарядки» on «Енергія»: the grid energy the station took, at the tariff the user typed. Counted from the
// minutes the site recorded, as the rest of the page: a charge while the site was closed is not in it.
import { ref, watch } from 'vue'
import type { Point } from './history'

const KEY = 'smd-tariff'
/** The tariff as typed, UAH per kWh: one for the whole site. */
export const tariff = ref(globalThis.localStorage?.getItem(KEY) ?? '')
watch(tariff, (v) => {
  try {
    localStorage.setItem(KEY, v)
  } catch {
    // Storage off or full: it lasts this visit.
  }
})

/** "4,32" or "4.32" → 4.32; empty, not a number or not above zero → null. */
export function parseTariff(v: string): number | null {
  const s = v.trim().replace(',', '.')
  const n = /^\d+(\.\d+)?$/.test(s) ? Number(s) : NaN
  return n > 0 ? n : null
}

export type GridIn = { today: number; week: number; intoBattery: number }

/**
 * kWh taken from the grid, the minutes it was there: today and over the stored week; intoBattery — the week's past
 * what went straight on to the appliances, the part that goes through the battery and its losses.
 */
export function gridKWh(points: Point[], nowMs: number): GridIn {
  const midnight = new Date(nowMs).setHours(0, 0, 0, 0)
  const kwh = (wattMinutes: number) => Math.round(wattMinutes / 60 / 10) / 100
  const grid = points.filter((p) => p.grid === true && p.inW > 0)
  return {
    today: kwh(grid.filter((p) => p.t >= midnight).reduce((a, p) => a + p.inW, 0)),
    week: kwh(grid.reduce((a, p) => a + p.inW, 0)),
    intoBattery: kwh(grid.reduce((a, p) => a + Math.max(0, p.inW - p.outW), 0)),
  }
}

const num = (v: number) => v.toFixed(2).replace('.', ',')

/** The card; overall: what of a grid kWh reaches the appliances through the battery (overall of «Втрати»), null until told. */
export function costCard(g: GridIn, uah: number | null, overall: number | null): { stats: { k: string; v: string; n: string }[]; note: string } {
  const money = (kwh: number) => (uah === null ? '—' : `≈ ${num(kwh * uah)} грн`)
  return {
    stats: [
      { k: 'За тиждень', v: money(g.week), n: `${num(g.week)} kWh з мережі` },
      { k: 'Сьогодні', v: money(g.today), n: `${num(g.today)} kWh з мережі` },
      overall === null
        ? { k: 'На втрати', v: '—', n: 'з’явиться, коли сайт порахує «Втрати за тиждень»' }
        : { k: 'На втрати', v: money(g.intoBattery * (1 - overall)), n: 'за тиждень: зарядка, інвертор і сама станція' },
    ],
    note:
      uah === null
        ? 'Вкажіть тариф — сайт порахує, скільки коштувала зарядка.'
        : 'Лише поки сайт був відкритий і станцію підключено: зарядка, коли сайт закритий, сюди не потрапила.',
  }
}
