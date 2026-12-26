// «Вартість зарядки» on «Енергія»: the grid energy the station took, at the tariff the user typed. Counted from the
// minutes the site recorded, as the rest of the page: a charge while the site was closed is not in it.
import { ref, watch } from 'vue'
import type { Point } from './history'
import { num, tr } from '../../i18n/tr'

const KEY = 'smd-tariff'
const ZONES = 'smd-tariff-zones'
const OLD_NIGHT = 'smd-tariff-night' // the night tariff typed before there were zones: becomes the 23:00–07:00 zone

const save = (key: string, v: string) => {
  try {
    localStorage.setItem(key, v)
  } catch {
    // Storage off or full: it lasts this visit.
  }
}

/** The base tariff as typed, UAH per kWh, one for the whole site: every hour no zone takes. */
export const tariff = ref(globalThis.localStorage?.getItem(KEY) ?? '')
watch(tariff, (v) => save(KEY, v))

/** "4,32" or "4.32" → 4.32; empty, not a number or not above zero → null. */
export function parseTariff(v: string): number | null {
  const s = v.trim().replace(',', '.')
  const n = /^\d+(\.\d+)?$/.test(s) ? Number(s) : NaN
  return n > 0 ? n : null
}

/** A tariff zone: the whole hours [from, to) by the clock here, over midnight when from > to; uah as typed. */
export type Zone = { from: number; to: number; uah: string }

const hourOk = (h: unknown) => Number.isInteger(h) && (h as number) >= 0 && (h as number) <= 23

/** The zones as stored; without any, the old night tariff as the 23:00–07:00 zone. */
export function readZones(get: (key: string) => string | null): Zone[] {
  try {
    const v = JSON.parse(get(ZONES) ?? 'null')
    if (Array.isArray(v)) return v.filter((z) => hourOk(z?.from) && hourOk(z?.to) && typeof z?.uah === 'string')
  } catch {
    return [] // broken: as if there were none
  }
  const night = get(OLD_NIGHT) ?? ''
  return parseTariff(night) === null ? [] : [{ from: 23, to: 7, uah: night }]
}
export const zones = ref<Zone[]>(readZones((k) => globalThis.localStorage?.getItem(k) ?? null))
watch(zones, (v) => save(ZONES, JSON.stringify(v)), { deep: true })
if (globalThis.localStorage?.getItem(OLD_NIGHT) != null) {
  save(ZONES, JSON.stringify(zones.value))
  localStorage.removeItem(OLD_NIGHT)
}

const inZone = (h: number, z: Zone) => (z.from < z.to ? h >= z.from && h < z.to : z.from > z.to && (h >= z.from || h < z.to))
/** The zones that count: with a price and at least an hour long. */
const active = (zs: Zone[]) => zs.filter((z) => z.from !== z.to && parseTariff(z.uah) !== null)
/** Which of the zones prices each hour of the day: the first that takes it; -1 — the base tariff. */
const owners = (zs: Zone[]) => Array.from({ length: 24 }, (_, h) => zs.findIndex((z) => inZone(h, z)))

/** UAH per kWh at each hour of the day. */
export function hourPrices(base: number, zs: Zone[]): number[] {
  const a = active(zs)
  return owners(a).map((i) => (i < 0 ? base : parseTariff(a[i].uah)!))
}

/** kWh by hour of the day (local clock) of the minutes given. */
export function hourKWh(points: Point[]): number[] {
  const wattMinutes = Array<number>(24).fill(0)
  for (const p of points) wattMinutes[new Date(p.t).getHours()] += p.inW
  return wattMinutes.map((w) => Math.round(w / 60) / 1000)
}

/** What kWh by hour cost at the prices by hour. */
export const costOf = (hours: number[], prices: number[]) => hours.reduce((a, kwh, h) => a + kwh * prices[h], 0)

export type GridIn = { today: number; week: number; intoBattery: number; todayHours: number[]; weekHours: number[] }

/**
 * kWh taken from the grid, the minutes it was there: today and over the stored week; intoBattery — the week's past
 * what went straight on to the appliances, the part that goes through the battery and its losses; todayHours and
 * weekHours — by the hour they were taken in, for the zones.
 */
export function gridKWh(points: Point[], nowMs: number): GridIn {
  const midnight = new Date(nowMs).setHours(0, 0, 0, 0)
  const kwh = (wattMinutes: number) => Math.round(wattMinutes / 60 / 10) / 100
  const grid = points.filter((p) => p.grid === true && p.inW > 0)
  const today = grid.filter((p) => p.t >= midnight)
  return {
    today: kwh(today.reduce((a, p) => a + p.inW, 0)),
    week: kwh(grid.reduce((a, p) => a + p.inW, 0)),
    intoBattery: kwh(grid.reduce((a, p) => a + Math.max(0, p.inW - p.outW), 0)),
    todayHours: hourKWh(today),
    weekHours: hourKWh(grid),
  }
}

const two = (v: number) => num(v, 2)
const hh = (h: number) => `${String(h).padStart(2, '0')}:00`

/** The week's kWh in each zone and outside them, and what charging only in the cheapest hours would have saved. */
function zoneLines(g: GridIn, base: number | null, zs: Zone[]): string[] {
  const a = active(zs)
  if (base === null || !a.length || g.week <= 0) return []
  const own = owners(a)
  const prices = hourPrices(base, a)
  const kwhOf = (i: number) => g.weekHours.reduce((s, kwh, h) => (own[h] === i ? s + kwh : s), 0)
  const each = [...a.map((z, i) => `${hh(z.from)}–${hh(z.to)} — ${two(kwhOf(i))} kWh`), tr`решта — ${two(kwhOf(-1))} kWh`].join(' · ')
  const lines = [tr`За тиждень: ${each}`]
  const cheapest = Math.min(...prices)
  const saved = costOf(g.weekHours, prices) - cheapest * g.weekHours.reduce((s, kwh) => s + kwh, 0)
  if (saved >= 0.005) {
    const i = own[prices.indexOf(cheapest)]
    lines.push(
      i < 0
        ? tr`Якби вся зарядка була поза зонами — дешевше на ${two(saved)} грн`
        : tr`Якби вся зарядка була з ${hh(a[i].from)} до ${hh(a[i].to)} — дешевше на ${two(saved)} грн`,
    )
  }
  return lines
}

/**
 * The card; overall: what of a grid kWh reaches the appliances through the battery (overall of «Втрати»), null until told;
 * zs: the tariff zones, none for a one-zone meter.
 */
export function costCard(
  g: GridIn,
  base: number | null,
  overall: number | null,
  zs: Zone[] = [],
): { stats: { k: string; v: string; n: string }[]; zones: string[]; note: string } {
  const money = (v: number | null) => (v === null ? '—' : tr`≈ ${two(v)} грн`)
  const prices = base === null ? null : hourPrices(base, zs)
  const cost = (hours: number[]) => (prices === null ? null : costOf(hours, prices))
  const week = cost(g.weekHours)
  // The losses' kWh are of no hour of their own: at the week's mean price.
  const mean = week !== null && g.week > 0 ? week / g.week : base
  return {
    stats: [
      { k: tr`За тиждень`, v: money(week), n: tr`${two(g.week)} kWh з мережі` },
      { k: tr`Сьогодні`, v: money(cost(g.todayHours)), n: tr`${two(g.today)} kWh з мережі` },
      overall === null
        ? { k: tr`На втрати`, v: '—', n: tr`з’явиться, коли сайт порахує «Втрати за тиждень»` }
        : { k: tr`На втрати`, v: money(mean === null ? null : g.intoBattery * (1 - overall) * mean), n: tr`за тиждень: зарядка, інвертор і сама станція` },
    ],
    zones: zoneLines(g, base, zs),
    note:
      base === null
        ? tr`Вкажіть тариф — сайт порахує, скільки коштувала зарядка.`
        : tr`Лише поки сайт був відкритий і станцію підключено: зарядка, коли сайт закритий, сюди не потрапила.`,
  }
}
