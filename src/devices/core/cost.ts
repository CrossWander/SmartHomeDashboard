// «Вартість зарядки» on «Енергія»: the grid energy the station took, at the tariff the user typed. Counted from the
// minutes the site recorded, as the rest of the page: a charge while the site was closed is not in it.
import { ref, watch } from 'vue'
import type { Point } from './history'

// The tariffs as typed, UAH per kWh, one each for the whole site: the day (or only) one and the night one, empty when the
// meter has one zone.
const typed = (key: string) => {
  const r = ref(globalThis.localStorage?.getItem(key) ?? '')
  watch(r, (v) => {
    try {
      localStorage.setItem(key, v)
    } catch {
      // Storage off or full: it lasts this visit.
    }
  })
  return r
}
export const tariff = typed('smd-tariff')
export const nightTariff = typed('smd-tariff-night')

/** The two-zone meter's night: 23:00–07:00 by the clock here. */
export function isNight(t: number): boolean {
  const h = new Date(t).getHours()
  return h >= 23 || h < 7
}

/** What kwh cost, nightKWh of them at the night tariff; all at uah without one. */
export const priced = (kwh: number, nightKWh: number, uah: number, night: number | null) =>
  (kwh - nightKWh) * uah + nightKWh * (night ?? uah)

/** "4,32" or "4.32" → 4.32; empty, not a number or not above zero → null. */
export function parseTariff(v: string): number | null {
  const s = v.trim().replace(',', '.')
  const n = /^\d+(\.\d+)?$/.test(s) ? Number(s) : NaN
  return n > 0 ? n : null
}

export type GridIn = { today: number; week: number; intoBattery: number; todayNight: number; weekNight: number }

/**
 * kWh taken from the grid, the minutes it was there: today and over the stored week; intoBattery — the week's past
 * what went straight on to the appliances, the part that goes through the battery and its losses; todayNight and
 * weekNight — of them, at night.
 */
export function gridKWh(points: Point[], nowMs: number): GridIn {
  const midnight = new Date(nowMs).setHours(0, 0, 0, 0)
  const kwh = (wattMinutes: number) => Math.round(wattMinutes / 60 / 10) / 100
  const grid = points.filter((p) => p.grid === true && p.inW > 0)
  const sum = (ps: Point[]) => kwh(ps.reduce((a, p) => a + p.inW, 0))
  const today = grid.filter((p) => p.t >= midnight)
  return {
    today: sum(today),
    week: sum(grid),
    intoBattery: kwh(grid.reduce((a, p) => a + Math.max(0, p.inW - p.outW), 0)),
    todayNight: sum(today.filter((p) => isNight(p.t))),
    weekNight: sum(grid.filter((p) => isNight(p.t))),
  }
}

const num = (v: number) => v.toFixed(2).replace('.', ',')

/**
 * The card; overall: what of a grid kWh reaches the appliances through the battery (overall of «Втрати»), null until told;
 * night: the night tariff, null for a one-zone meter. zones: the week's night kWh and what charging only at night would
 * have saved.
 */
export function costCard(
  g: GridIn,
  uah: number | null,
  overall: number | null,
  night: number | null = null,
): { stats: { k: string; v: string; n: string }[]; zones: string | null; note: string } {
  const money = (v: number | null) => (v === null ? '—' : `≈ ${num(v)} грн`)
  const cost = (kwh: number, nightKWh: number) => (uah === null ? null : priced(kwh, nightKWh, uah, night))
  const week = cost(g.week, g.weekNight)
  // The losses' kWh are of no zone of their own: at the week's mean price.
  const mean = week !== null && g.week > 0 ? week / g.week : uah
  const saved = uah === null || night === null ? 0 : (g.week - g.weekNight) * (uah - night)
  return {
    stats: [
      { k: 'За тиждень', v: money(week), n: `${num(g.week)} kWh з мережі` },
      { k: 'Сьогодні', v: money(cost(g.today, g.todayNight)), n: `${num(g.today)} kWh з мережі` },
      overall === null
        ? { k: 'На втрати', v: '—', n: 'з’явиться, коли сайт порахує «Втрати за тиждень»' }
        : { k: 'На втрати', v: money(mean === null ? null : g.intoBattery * (1 - overall) * mean), n: 'за тиждень: зарядка, інвертор і сама станція' },
    ],
    zones:
      uah === null || night === null || g.week <= 0
        ? null
        : `За тиждень вночі ${num(g.weekNight)} kWh з ${num(g.week)}${saved >= 0.005 ? ` · якби вся зарядка була вночі — дешевше на ${num(saved)} грн` : ''}`,
    note:
      uah === null
        ? 'Вкажіть тариф — сайт порахує, скільки коштувала зарядка.'
        : 'Лише поки сайт був відкритий і станцію підключено: зарядка, коли сайт закритий, сюди не потрапила.',
  }
}
