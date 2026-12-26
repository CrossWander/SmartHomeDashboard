import type { Reading } from './types'
import { locale } from '../../i18n/lang'
import { tr } from '../../i18n/tr'

/** One minute of station data; t is the start of the minute (ms). grid: was the grid present (undefined in points saved before it was recorded). */
export type Point = { t: number; soc: number; inW: number; outW: number; grid?: boolean }

const finite = (v: unknown) => typeof v === 'number' && Number.isFinite(v)
/** A minute as the history keeps it: what comes from a file or the cloud is checked, a broken one would stop the reading. */
export const isPoint = (p: unknown): p is Point => {
  const m = p as Partial<Record<keyof Point, unknown>> | null
  return typeof m === 'object' && m !== null && finite(m.t) && finite(m.soc) && finite(m.inW) && finite(m.outW)
}

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE

export class MinuteAggregator {
  private minute = -1
  private n = 0
  private soc = 0
  private inW = 0
  private outW = 0
  private grid = false

  /** Adds a sample; returns the finished previous minute when a new one starts. */
  add(s: Reading, nowMs: number): Point | null {
    const minute = Math.floor(nowMs / MINUTE) * MINUTE
    let done: Point | null = null
    if (minute !== this.minute) {
      if (this.n)
        done = {
          t: this.minute,
          soc: Math.round((this.soc / this.n) * 10) / 10,
          inW: Math.round(this.inW / this.n),
          outW: Math.round(this.outW / this.n),
          grid: this.grid,
        }
      this.minute = minute
      this.n = this.soc = this.inW = this.outW = 0
      this.grid = false
    }
    this.n++
    this.soc += s.soc
    this.inW += s.inTotal
    this.outW += s.outTotal
    this.grid ||= s.gridHz > 0 || s.acIn > 0
    return done
  }
}

/** Stored history covers a week, for the 7-day chart. */
export const trimHistory = (points: Point[], nowMs: number) => points.filter((p) => p.t >= nowMs - 7 * DAY)

/**
 * usedKWh: what went out (plus the charge lost in gaps); ownKWh: what the station spent itself, null when not counted.
 * mixed: charge lost in a gap is in usedKWh, so a part of it is the station's own, and how much is not known.
 */
export type Outage = { start: number; end: number | null; minutes: number; usedKWh: number; ownKWh: number | null; socFrom: number; socTo: number; mixed?: true }

const GAP = 2 * MINUTE

/** What the station did while nothing was recorded, told by its charge before (a) and after (b) the gap. */
export type GapKind = 'off' | 'feeding' | 'charging'

/**
 * Rose: it charged. Fell at least 0.5 % an hour: it fed the house (10 W is about that; 50 W is 2.4 % an hour).
 * Otherwise it was off or nothing drew from it: a live night off went 95 → 92 % in 19.5 h, 0.15 % an hour.
 */
export function gapKind(a: Point, b: Point): GapKind {
  if (b.soc > a.soc + 1) return 'charging'
  return a.soc - b.soc >= (0.5 * (b.t - a.t)) / (60 * MINUTE) ? 'feeding' : 'off'
}

const GAP_NOTE: Record<GapKind, string> = {
  off: tr`станція була вимкнена або без навантаження`,
  feeding: tr`сайт не записував — станція живила дім`,
  charging: tr`сайт не записував — станція заряджалась`,
}
export const gapNote = (k: GapKind) => GAP_NOTE[k]

/** The last point before t (points in time order): where a gap that runs into a chart's window began. */
export function lastBefore(points: Point[], t: number): Point | null {
  for (let i = points.length - 1; i >= 0; i--) if (points[i].t < t) return points[i]
  return null
}

/**
 * Runs of minutes without the grid, newest first; end null = still going on. A run continues across
 * missing data when the grid was off on both sides and, for a gap over an hour, the charge kept falling
 * (the station fed the house while the site was closed). A gap where it charged, or a long one where it
 * hardly moved (station off: the grid then is unknown), ends the run at the last record.
 * capacityWh counts the charge lost in a gap into usedKWh; callers that need only the times leave it out.
 */
export function outages(points: Point[], nowMs: number, capacityWh = 0): Outage[] {
  const out: Outage[] = []
  let run: Point[] = []
  const close = () => {
    if (!run.length) return
    const last = run.at(-1)!
    // Going on while the newest minute is fresh: with a reading a minute it is recorded only when the next one comes,
    // and a connect may take seconds more — two readings' time and some.
    const end = last === points.at(-1) && nowMs - last.t <= 4 * MINUTE ? null : last.t + MINUTE
    const ms = (end ?? nowMs) - run[0].t
    // Recorded minutes count their power; a gap counts the charge the battery lost during it.
    let wh = 0
    let lost = 0
    run.forEach((p, i) => {
      wh += p.outW / 60
      const prev = run[i - 1]
      if (prev && p.t - prev.t > GAP) lost += (Math.max(0, prev.soc - p.soc) / 100) * capacityWh
    })
    wh += lost
    // The station's own: what the charge lost past what went out. Not with the sun charging it meanwhile, nor on a
    // drop under 1 % (a 0.1 % step is 2 Wh, so it would be mostly rounding).
    const drop = run[0].soc - last.soc
    const own = (drop / 100) * capacityWh - wh
    const counted = capacityWh > 0 && drop >= 1 && own >= 0 && !run.some((p) => p.inW > 4)
    if (ms >= 2 * MINUTE)
      out.push({
        start: run[0].t,
        end,
        minutes: Math.round(ms / MINUTE),
        usedKWh: Math.round(wh / 10) / 100,
        ownKWh: counted ? Math.round(own / 10) / 100 : null,
        socFrom: run[0].soc,
        socTo: last.soc,
        ...(lost > 0 && { mixed: true }),
      })
    run = []
  }
  for (const p of points) {
    if (p.grid !== false) {
      close()
      continue
    }
    const prev = run.at(-1)
    if (prev && p.t - prev.t > GAP) {
      const kind = gapKind(prev, p)
      if (kind === 'charging' || (kind === 'off' && p.t - prev.t > 60 * MINUTE)) close()
    }
    run.push(p)
  }
  close()
  return out.reverse()
}

export type DayEnergy = { day: number; outKWh: number; inKWh: number; offMin: number; recordedMin: number }

/**
 * By day, newest first, for the last `days` days: what the station gave and took in the recorded minutes
 * (while the site is closed nothing is recorded, and nothing is guessed), and how long the grid was off.
 */
export function dailyEnergy(points: Point[], nowMs: number, days = 7): DayEnergy[] {
  const offs = outages(points, nowMs)
  const kwh = (wattMinutes: number) => Math.round(wattMinutes / 60 / 10) / 100
  return Array.from({ length: days }, (_, i) => {
    const d = new Date(nowMs)
    d.setHours(0, 0, 0, 0)
    d.setDate(d.getDate() - i) // by the calendar, so a day with a clock change is still one day
    const day = d.getTime()
    const end = d.setDate(d.getDate() + 1)
    const mine = points.filter((p) => p.t >= day && p.t < end)
    const offMs = offs.reduce((a, o) => a + Math.max(0, Math.min(o.end ?? nowMs, end) - Math.max(o.start, day)), 0)
    return {
      day,
      outKWh: kwh(mine.reduce((a, p) => a + p.outW, 0)),
      inKWh: kwh(mine.reduce((a, p) => a + p.inW, 0)),
      offMin: Math.round(offMs / MINUTE),
      recordedMin: mine.length,
    }
  })
}

/** Local "2026-12-01 08:05": Excel reads it as a date and time. */
export function stamp(t: number): string {
  const d = new Date(t)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** A number cell, or empty: stored days can come from a restored file, and text there could be an Excel formula. */
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? String(v) : '')

/** The minutes as CSV for Excel set to Ukrainian: ";" between columns, decimal comma, BOM so the Cyrillic header opens right. In every language of the site: Excel goes by the settings of Windows. */
export function historyCsv(points: Point[]): string {
  const grid = (g?: boolean) => (g === undefined ? '' : g ? tr`так` : tr`ні`)
  const rows = points.map((p) => [stamp(p.t), num(p.soc).replace('.', ','), num(p.inW), num(p.outW), grid(p.grid)].join(';') + '\r\n')
  return [`\uFEFF${tr`Час;Заряд, %;Отримує, W;Віддає, W;Мережа`}\r\n`, ...rows].join('')
}

/**
 * Minutes between time labels: the shortest round step that keeps about 150 px per time label (56 px per day label).
 * Past two days the labels are days (every 1, 2 or 3), however wide the chart is.
 */
export function tickStepMin(spanMs: number, plotW: number): number {
  const days = spanMs > 2 * DAY
  // Times about 150 px apart, as in the mockup; the short day labels fit closer.
  const max = Math.max(days ? 2 : 3, Math.floor(plotW / (days ? 56 : 150)))
  const steps = days ? [1440, 2880, 4320] : [5, 10, 15, 30, 60, 120, 180, 240, 360, 480, 720, 1440]
  return steps.find((m) => spanMs <= max * m * MINUTE) ?? steps.at(-1)!
}

const WEEKDAY = [tr`нд`, tr`пн`, tr`вт`, tr`ср`, tr`чт`, tr`пт`, tr`сб`]

// One formatter for all labels: building one per call costs more than the whole chart.
const HM = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' })

/** "14:00", or "пн 30" when the labels are a day or more apart. */
export function tickLabel(t: number, stepMin: number): string {
  const d = new Date(t)
  if (stepMin >= 1440) return `${WEEKDAY[d.getDay()]} ${d.getDate()}`
  return HM.format(d)
}

/** Labels on round local times between from and to: every step minutes, or every n-th local midnight. */
export function timeTicks(from: number, to: number, plotW: number): { t: number; label: string }[] {
  const step = tickStepMin(to - from, plotW)
  const d = new Date(from)
  const out: number[] = []
  if (step >= 1440) {
    d.setHours(0, 0, 0, 0)
    for (let i = 0; d.getTime() <= to; d.setDate(d.getDate() + 1)) // by date, so a DST day is still one day
      if (d.getTime() >= from && i++ % (step / 1440) === 0) out.push(d.getTime())
  } else {
    d.setMinutes(0, 0, 0)
    for (; d.getTime() <= to; d.setMinutes(d.getMinutes() + Math.min(step, 30)))
      if (d.getTime() >= from && (d.getHours() * 60 + d.getMinutes()) % step === 0) out.push(d.getTime())
  }
  return out.map((t) => ({ t, label: tickLabel(t, step) }))
}

/** Averages of each block of `minutes`, at the block start: a week of minutes is too many points to draw. */
export function downsample(points: Point[], minutes: number): Point[] {
  const size = minutes * MINUTE
  const out: Point[] = []
  let block: Point[] = []
  const flush = () => {
    if (!block.length) return
    const avg = (f: (p: Point) => number) => block.reduce((a, p) => a + f(p), 0) / block.length
    out.push({ t: Math.floor(block[0].t / size) * size, soc: Math.round(avg((p) => p.soc) * 10) / 10, inW: Math.round(avg((p) => p.inW)), outW: Math.round(avg((p) => p.outW)) })
    block = []
  }
  for (const p of points) {
    if (block.length && Math.floor(p.t / size) !== Math.floor(block[0].t / size)) flush()
    block.push(p)
  }
  flush()
  return out
}

/** One point per minute, in time order; on the same minute `b` wins. */
export function mergePoints(a: Point[], b: Point[]): Point[] {
  const byT = new Map<number, Point>()
  for (const p of [...a, ...b]) byT.set(p.t, p)
  return [...byT.values()].sort((x, y) => x.t - y.t)
}

/** Splits where data is missing (site was closed), so the chart does not draw across the gap. */
export function splitGaps(points: Point[], maxGapMs = 2 * MINUTE): Point[][] {
  const out: Point[][] = []
  for (const p of points) {
    const seg = out.at(-1)
    if (seg && p.t - seg.at(-1)!.t <= maxGapMs) seg.push(p)
    else out.push([p])
  }
  return out
}

// Plain IndexedDB, one key per station and local day ("history:POWER-0084:2026-11-30", at most 1 440 points):
// a save every minute rewrites only today, not the whole week.
const HISTORY = (id: string) => `history:${id}:`
const RAW = (id: string) => `raw:${id}:`
// Stored before stations had names; the first station takes them.
const OLD_HISTORY = 'fossibot-history-'
const OLD_SINGLE = 'fossibot-history' // everything in one array, as stored before days
const OLD_RAW = 'fossibot-raw-'
const pad = (n: number) => String(n).padStart(2, '0')
function dayKey(t: number, prefix: string): string {
  const d = new Date(t)
  return `${prefix}${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
const req = <T>(r: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
let dbp: Promise<IDBDatabase> | undefined

// The connection is cached, but dropped on any failure or close (iOS closes it after
// the app sits in the background), so the next load/save opens a fresh one.
function db(): Promise<IDBDatabase> {
  return (dbp ??= new Promise((resolve, reject) => {
    const r = indexedDB.open('smd', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('kv')
    r.onsuccess = () => {
      r.result.onclose = () => (dbp = undefined)
      resolve(r.result)
    }
    r.onerror = () => reject(r.error)
  }))
}

/**
 * The station's stored days, in time order; drops days past the week. adopt: also take the history
 * and raw days stored before stations had names (only the first station does).
 */
export async function loadHistory(id: string, adopt = false): Promise<Point[]> {
  if (typeof indexedDB === 'undefined') return []
  try {
    const store = (await db()).transaction('kv', 'readwrite').objectStore('kv')
    const allKeys = (await req(store.getAllKeys())) as string[]
    const old = adopt ? allKeys.filter((k) => k === OLD_SINGLE || k.startsWith(OLD_HISTORY)) : []
    const keys = [...allKeys.filter((k) => k.startsWith(HISTORY(id))), ...old]
    const stored = await Promise.all(keys.map((k) => req(store.get(k) as IDBRequest<Point[] | undefined>)))
    const all = mergePoints([], stored.flatMap((v) => v ?? []))
    // A week back from the newest minute (a station not read for days keeps its last week), but not from one dated
    // ahead of now (a device whose clock ran ahead): it would take the real days with it.
    const kept = trimHistory(all, Math.min(all.at(-1)?.t ?? 0, Date.now()))
    const days = new Map<string, Point[]>()
    for (const p of kept) {
      const k = dayKey(p.t, HISTORY(id))
      if (!days.has(k)) days.set(k, [])
      days.get(k)!.push(p)
    }
    if (old.length) for (const [k, v] of days) store.put(v, k)
    for (const k of keys) if (!days.has(k)) store.delete(k)
    if (adopt)
      for (const k of allKeys.filter((k) => k.startsWith(OLD_RAW))) {
        store.put(await req(store.get(k)), RAW(id) + k.slice(OLD_RAW.length))
        store.delete(k)
      }
    return kept
  } catch {
    dbp = undefined
    return []
  }
}

/**
 * Saves the day of the newest point, merged with what is stored for that day in one transaction:
 * another window or a failed load must not cost stored minutes. Earlier days were saved while they were today.
 */
export async function saveHistory(id: string, points: Point[]): Promise<void> {
  const last = points.at(-1)
  if (typeof indexedDB === 'undefined' || !last) return
  try {
    const from = new Date(last.t).setHours(0, 0, 0, 0)
    const today = points.filter((p) => p.t >= from)
    const key = dayKey(last.t, HISTORY(id))
    const tx = (await db()).transaction('kv', 'readwrite')
    const store = tx.objectStore('kv')
    const stored = (await req(store.get(key) as IDBRequest<Point[] | undefined>)) ?? []
    store.put(mergePoints(stored, today), key)
    // Done once written: a reload right after (the cloud's minutes) must not drop it, and a dropped one is a failure.
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve()
      tx.onerror = tx.onabort = () => reject(tx.error)
    })
  } catch {
    dbp = undefined // storage full, private mode or a closed connection: try afresh next minute
  }
}

// Raw registers, a minute at a time, kept a week in days of their own ("raw:POWER-0084:2026-12-01"): only 22 of the
// 80 registers are documented, and a few days of charging, discharging, full charge and night tell what the rest mean.

/** s: the status registers (0x04); c: the settings registers (0x03), only when they changed. */
export type RawMinute = { t: number; s: number[]; c?: number[] }

/** Adds a minute to its day and drops raw days past the week. */
export async function saveRaw(id: string, m: RawMinute): Promise<void> {
  if (typeof indexedDB === 'undefined') return
  try {
    const key = dayKey(m.t, RAW(id))
    const oldest = dayKey(m.t - 7 * DAY, RAW(id))
    const store = (await db()).transaction('kv', 'readwrite').objectStore('kv')
    const stored = (await req(store.get(key) as IDBRequest<RawMinute[] | undefined>)) ?? []
    store.put([...stored, m], key)
    for (const k of (await req(store.getAllKeys())) as string[]) if (k.startsWith(RAW(id)) && k < oldest) store.delete(k)
  } catch {
    dbp = undefined // as for history: try afresh next minute
  }
}

/** Every stored raw minute of the station, in time order. */
export async function loadRaw(id: string): Promise<RawMinute[]> {
  if (typeof indexedDB === 'undefined') return []
  try {
    const store = (await db()).transaction('kv', 'readonly').objectStore('kv')
    const keys = ((await req(store.getAllKeys())) as string[]).filter((k) => k.startsWith(RAW(id)))
    const days = await Promise.all(keys.map((k) => req(store.get(k) as IDBRequest<RawMinute[] | undefined>)))
    return days.flatMap((d) => d ?? []).sort((a, b) => a.t - b.t)
  } catch {
    dbp = undefined
    return []
  }
}

/** Deletes everything stored for a station the user removed. */
export async function dropStationData(id: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return
  try {
    const store = (await db()).transaction('kv', 'readwrite').objectStore('kv')
    for (const k of (await req(store.getAllKeys())) as string[]) if (k.startsWith(HISTORY(id)) || k.startsWith(RAW(id))) store.delete(k)
  } catch {
    dbp = undefined
  }
}

/** Every station's stored days, history and raw, by key: for a backup. only: just the keys with this prefix (the cloud
 *  needs the history, not the week of raw registers). */
export async function dumpDays(only?: 'history:'): Promise<Record<string, unknown>> {
  try {
    const store = (await db()).transaction('kv', 'readonly').objectStore('kv')
    const keys = ((await req(store.getAllKeys())) as string[]).filter((k) => (only ? k.startsWith(only) : k.startsWith('history:') || k.startsWith('raw:')))
    return Object.fromEntries(await Promise.all(keys.map(async (k) => [k, await req(store.get(k))])))
  } catch (e) {
    dbp = undefined // a closed connection: the next try opens a fresh one
    throw e
  }
}

/** Puts the days of a backup in place of everything stored; resolves once they are written, throws if they are not. */
export async function replaceDays(days: Record<string, unknown>): Promise<void> {
  try {
    const tx = (await db()).transaction('kv', 'readwrite')
    const store = tx.objectStore('kv')
    for (const k of (await req(store.getAllKeys())) as string[]) store.delete(k)
    for (const [k, v] of Object.entries(days)) store.put(v, k)
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve()
      tx.onerror = tx.onabort = () => reject(tx.error)
    })
  } catch (e) {
    dbp = undefined
    throw e
  }
}

/** A row per minute: st0..st79, then set0..set79 carried on from the last settings read. Same Excel format as historyCsv. */
export function rawCsv(minutes: RawMinute[]): string {
  const names = (p: string) => Array.from({ length: 80 }, (_, i) => `${p}${i}`)
  let c: unknown[] = Array(80).fill('')
  const rows = minutes.map((m) => {
    if (m.c) c = m.c
    return [stamp(m.t), ...m.s.map(num), ...c.map(num)].join(';') + '\r\n'
  })
  return [`\uFEFF${[tr`Час`, ...names('st'), ...names('set')].join(';')}\r\n`, ...rows].join('')
}
