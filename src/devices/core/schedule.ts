import { effectScope, ref, watch, type Ref } from 'vue'

// The DTEK outage schedule of one queue, so «Світло за графіком о» fills itself; a time typed in still wins
// (powerReturn.ts). Source: the public aggregator chaichuk/UA-power-outages-monitor on GitHub, which browsers may
// read. YASNO, DTEK's own, does not let other sites read it (no CORS header). The file is the same for everyone and
// the queue is picked here, so nothing about the user leaves the browser.
export const SCHEDULE_URL = 'https://raw.githubusercontent.com/chaichuk/UA-power-outages-monitor/main/artifacts/last-message.json'
// ponytail: Dnipro (ДнЕМ) only; a region picker if another city is ever needed.
export const REGION = 'dnipro-dnem'
const EVERY = 15 * 60_000

/** By local date "YYYY-MM-DD": the 48 half hours from midnight, true = power by the schedule. */
export type ScheduleDays = Record<string, boolean[]>

const pad = (n: number) => String(n).padStart(2, '0')
const hhmm = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`
const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/** «14.1»; a comma or spaces are forgiven; null for anything else. */
export function validQueue(q: string): string | null {
  const v = q.trim().replace(',', '.')
  return /^\d{1,2}\.\d$/.test(v) ? v : null
}

const regionOf = (json: unknown) => {
  const regions = (json as { regions?: unknown } | null)?.regions
  return Array.isArray(regions) ? regions.find((r) => r?.cpu === REGION) : undefined
}

/** The queue's days from the aggregator's file: schedule[queue][date]["HH:MM"] = 1 power, 2 none. */
export function parseSchedule(json: unknown, queue: string): ScheduleDays {
  const sch: unknown = regionOf(json)?.schedule?.[queue]
  const out: ScheduleDays = {}
  if (!sch || typeof sch !== 'object') return out
  for (const [day, cells] of Object.entries(sch)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !cells || typeof cells !== 'object') continue
    const v = Array.from({ length: 48 }, (_, i) => (cells as Record<string, unknown>)[hhmm(i * 30)])
    // Anything but 1 and 2 (a «possible» mark the aggregator might add) leaves the day out rather than guess.
    if (v.every((x) => x === 1 || x === 2)) out[day] = v.map((x) => x === 1)
  }
  return out
}

/**
 * What the file says beside the days. no-queue: it has no such queue (one with no day yet it has). emergency: emergency
 * outages are declared, for today or for tomorrow — the file does not say which. The days it has then are the planned
 * ones (the source puts them in since 2026-12-28), and they may not hold.
 */
export function fileState(json: unknown, queue: string): 'ok' | 'no-queue' | 'emergency' {
  const region = regionOf(json)
  if (!region?.schedule?.[queue]) return 'no-queue'
  return region.emergency === true ? 'emergency' : 'ok'
}

/**
 * When the power comes back by the schedule: the first half hour with power after the one now. null when the
 * schedule says there is power now (the outage is off schedule) or the day it comes back is not published yet.
 * ponytail: the browser's local time is taken as Kyiv's; the site is used in Ukraine.
 */
export function scheduledReturn(days: ScheduleDays, nowMs: number): Date | null {
  const now = new Date(nowMs)
  let day = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  let i = Math.floor((now.getHours() * 60 + now.getMinutes()) / 30)
  if (days[dayKey(day)]?.[i] !== false) return null
  for (;;) {
    if (++i === 48) {
      day = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1)
      i = 0
    }
    const cells = days[dayKey(day)]
    if (!cells) return null
    if (cells[i]) return new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, i * 30)
  }
}

/** The schedule at a moment: true power, false none, null when that day is not published. */
export function lightAt(days: ScheduleDays, t: number): boolean | null {
  const d = new Date(t)
  return days[dayKey(d)]?.[Math.floor((d.getHours() * 60 + d.getMinutes()) / 30)] ?? null
}

/**
 * Whether an outage from t is the schedule's: none by it then, or within 15 min (DTEK cuts a little early or late);
 * null when that day is not published.
 */
export function plannedAt(days: ScheduleDays, t: number): boolean | null {
  const now = lightAt(days, t)
  const soon = lightAt(days, t + 15 * 60_000)
  return now === null || soon === null ? null : !now || !soon
}

/**
 * The fresh days, and yesterday from the cache (the file has it no more), up to the day after tomorrow. A day from today
 * on that the file dropped was called off, so it is not kept either.
 */
export function mergeDays(cached: ScheduleDays, fresh: ScheduleDays, nowMs: number): ScheduleDays {
  const now = new Date(nowMs)
  const from = dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))
  const to = dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2)) // no more is published: a file with more is broken
  const today = dayKey(now)
  return Object.fromEntries(Object.entries({ ...cached, ...fresh }).filter(([d]) => d >= from && d <= to && (d < today || d in fresh)))
}

export type Change = { at: Date; on: boolean; until: Date | null }

/** The next changes from now over the published days; until null: the schedule after it is not out yet. */
export function nextChanges(days: ScheduleDays, nowMs: number, max = 3): Change[] {
  const now = new Date(nowMs)
  const seq: { t: Date; on: boolean }[] = []
  for (let d = 0; ; d++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + d)
    const cells = days[dayKey(day)]
    if (!cells) break
    cells.forEach((on, i) => seq.push({ t: new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, i * 30), on }))
  }
  const out: Change[] = []
  for (let j = Math.floor((now.getHours() * 60 + now.getMinutes()) / 30) + 1; j < seq.length; j++) {
    if (seq[j].on === seq[j - 1].on) continue
    if (out.length) out[out.length - 1].until = seq[j].t
    if (out.length === max) break
    out.push({ at: seq[j].t, on: seq[j].on, until: null })
  }
  return out
}

/** The start of the next planned outage (in one now: the one after it), or null. */
export const nextOutage = (days: ScheduleDays, nowMs: number) => nextChanges(days, nowMs, 2).find((c) => !c.on)?.at ?? null

// Stored in the browser: the queue, and the last file's days for it (used offline).
const QUEUE = 'smd-queue'
const CACHE = 'smd-schedule'

export type ScheduleState = 'off' | 'ok' | 'no-queue' | 'emergency' | 'error'
let store:
  | { queue: Ref<string>; days: Ref<ScheduleDays>; fetched: Ref<number | null>; state: Ref<ScheduleState>; refresh: () => Promise<void> }
  | undefined

export function useSchedule() {
  if (!store) {
    const queue = ref(validQueue(localStorage.getItem(QUEUE) ?? '') ?? '')
    let cached: { queue?: string; fetched?: number; days?: ScheduleDays } | null = null
    try {
      cached = JSON.parse(localStorage.getItem(CACHE) ?? 'null')
    } catch {
      /* none */
    }
    const ok = cached?.queue === queue.value && cached.days && typeof cached.days === 'object'
    const days = ref<ScheduleDays>(ok ? cached!.days! : {})
    const fetched = ref<number | null>(ok ? (cached!.fetched ?? null) : null)
    const state = ref<ScheduleState>(queue.value ? 'ok' : 'off')

    async function refresh() {
      const q = queue.value
      if (!q) return
      try {
        // GitHub sometimes holds the file for 15–30 s (seen live): give up and keep the last one rather than wait.
        const res = await fetch(SCHEDULE_URL, { signal: AbortSignal.timeout(20_000) })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const file: unknown = await res.json()
        const fresh = parseSchedule(file, q)
        if (q !== queue.value) return // changed while loading
        days.value = mergeDays(days.value, fresh, Date.now())
        fetched.value = Date.now()
        state.value = fileState(file, q)
        localStorage.setItem(CACHE, JSON.stringify({ queue: q, fetched: fetched.value, days: days.value }))
      } catch {
        state.value = 'error' // the cached days stay
      }
    }

    // Only in a browser: tests run without one and must not reach the network.
    const browser = typeof window !== 'undefined'
    effectScope(true).run(() => {
      watch(queue, (q) => {
        localStorage.setItem(QUEUE, q)
        days.value = {}
        fetched.value = null
        state.value = q ? 'ok' : 'off'
        if (browser) void refresh()
      })
    })
    if (browser) {
      void refresh()
      setInterval(() => void refresh(), EVERY)
    }
    store = { queue, days, fetched, state, refresh }
  }
  return store
}
