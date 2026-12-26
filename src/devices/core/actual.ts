import { watch } from 'vue'
import { outages, stamp, type Point } from './history'
import { clock, formatDuration } from './runway'
import { lightAt, type ScheduleDays } from './schedule'
import type { Station } from './station'
import { locale } from '../../i18n/lang'
import { tr } from '../../i18n/tr'

// «Фактично»: what the stations saw of the grid today until now, against the schedule. The house has power while any
// station sees the grid. A gap the site did not record counts as off when the station was off on both sides of it and
// kept feeding the house (as «Відключення» counts it); otherwise it is not known.

const MIN = 60_000
const SKIP = 2 * MIN // readings this far apart leave no unseen minute between them
const hm = (t: number) => clock(new Date(t))

/** A stretch of today: off, on, or not recorded (the site was closed: it may still count as off). */
export type FactSegment = { from: number; to: number; kind: 'off' | 'on' | 'unseen' }
/**
 * Minutes of the day until now: without the grid, without it by the schedule, not known (the site was closed), and
 * without the grid while the schedule had it (none in days kept before 2026-12-09).
 */
export type FactMinutes = { off: number; plan: number; unknown: number; outside?: number }
/** since: when the outage going on now began; null when there is none, or it is not known. */
export type Fact = { segments: FactSegment[]; since: number | null; text: string; short: string; minutes: FactMinutes }

/** null when the site recorded under half an hour today: too little to compare. scheduled: the light by the schedule. */
export function actualDay(histories: Point[][], dayStart: number, nowMs: number, scheduled: (t: number) => boolean | null): Fact | null {
  const n = Math.max(0, Math.floor((nowMs - dayStart) / MIN))
  const light: (boolean | null)[] = Array(n).fill(null)
  const seen: boolean[] = Array(n).fill(false)
  const ix = (t: number) => Math.floor((t - dayStart) / MIN)
  const going: number[] = [] // starts of the outages going on now, by station
  for (const points of histories) {
    for (const o of outages(points, nowMs)) {
      if (o.end === null) going.push(o.start)
      for (let i = Math.max(0, ix(o.start)); i < Math.min(n, ix(o.end ?? nowMs)); i++) light[i] ??= false
    }
    // A reading a minute (the station shared) may drift past a minute: up to SKIP apart, the minutes between are seen,
    // with the grid as the earlier reading had it.
    points.forEach((p, k) => {
      if (p.grid === undefined) return
      const prev = points[k - 1]
      const from = prev?.grid !== undefined && p.t - prev.t <= SKIP ? ix(prev.t) + 1 : ix(p.t)
      for (let i = Math.max(0, from); i <= Math.min(n - 1, ix(p.t)); i++) {
        seen[i] = true
        light[i] = (i < ix(p.t) ? prev!.grid! : p.grid) || (light[i] ?? false)
      }
    })
    // The latest reading likewise up to now: the next one is not due yet. A minute is recorded once the next reading
    // comes, so the newest is a minute older still.
    const last = points.at(-1)
    if (last?.grid !== undefined && nowMs - last.t <= SKIP + MIN)
      for (let i = Math.max(0, ix(last.t) + 1); i < n; i++) {
        seen[i] = true
        light[i] = last.grid || (light[i] ?? false)
      }
  }
  if (seen.filter(Boolean).length < 30) return null

  const segments: FactSegment[] = []
  const offRuns: [number, number][] = [] // minutes [from, to)
  for (let i = 0; i < n; i++) {
    const kind = !seen[i] ? 'unseen' : light[i] ? 'on' : 'off'
    const t = dayStart + i * MIN
    const last = segments.at(-1)
    if (last?.kind === kind) last.to = t + MIN
    else segments.push({ from: t, to: t + MIN, kind })
    if (light[i] !== false) continue
    const run = offRuns.at(-1)
    if (run?.[1] === i) run[1] = i + 1
    else offRuns.push([i, i + 1])
  }
  const current = n > 0 && light[n - 1] === false ? offRuns.at(-1)! : null
  // Begun before today: the station knows when.
  const since = !current ? null : current[0] > 0 ? dayStart + current[0] * MIN : going.length ? Math.min(...going) : null

  let total = 0
  let outside = 0
  let during = 0
  let unknown = 0
  let plan = 0
  for (let i = 0; i < n; i++) {
    const s = scheduled(dayStart + i * MIN)
    if (s === false) plan++
    if (light[i] === false) {
      total++
      if (s !== false) outside++
    } else if (light[i] === null) unknown++
    else if (s === false) during++
  }

  const dur = formatDuration
  const list = offRuns.map(([a, b]) => (current && b === n ? tr`з ${hm(since ?? dayStart + a * MIN)}` : `${hm(dayStart + a * MIN)}–${hm(dayStart + b * MIN)}`))
  const vs =
    outside && during ? tr`Поза графіком — ${dur(outside)}, а під час графіка світло ще було ${dur(during)}.`
    : outside ? tr`Поза графіком — ${dur(outside)}.`
    : during ? tr`Під час графіка світло ще було ${dur(during)}.`
    : ''
  const text = [
    total ? tr`Фактично світла не було: ${list.join(', ')} — ${dur(total)}.`
    : unknown ? tr`Фактично світло сьогодні не зникало, поки сайт бачив станцію.`
    : tr`Фактично світло сьогодні не зникало.`,
    vs,
    unknown ? tr`Про ${dur(unknown)} даних немає — сайт був закритий або станція не на зв’язку.` : '',
  ]
    .filter(Boolean)
    .join(' ')
  const diff = total - plan
  const short = !total
    ? unknown
      ? tr`Поки сайт був відкритий, світло не зникало.`
      : plan
        ? tr`Сьогодні світло не зникало, хоча за графіком мало не бути ${dur(plan)}.`
        : tr`Сьогодні світло не зникало.`
    : unknown
      ? tr`Сьогодні без світла щонайменше ${dur(total)} — ще ${dur(unknown)} без даних.`
      : Math.abs(diff) < 5
        ? tr`Сьогодні без світла ${dur(total)} — як за графіком.`
        : diff > 0
          ? tr`Сьогодні без світла ${dur(total)} — на ${dur(diff)} більше, ніж за графіком.`
          : tr`Сьогодні без світла ${dur(total)} — на ${dur(-diff)} менше, ніж за графіком.`
  return { segments, since, text, short, minutes: { off: total, plan, unknown, outside } }
}

// The week against the schedule: the schedule of days before yesterday is not kept, so each day's minutes are kept on
// their own, for good, while the day's schedule is known (today and yesterday) — for the house, as «Фактично».
const KEY = 'smd-fact-days'
const DAY = 86_400_000
const dayKey = (t: number) => stamp(t).slice(0, 10)

export function loadFactDays(): Record<string, FactMinutes> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {}
  } catch {
    return {}
  }
}

/** Today until now and yesterday whole, each while its schedule is known; written only when it changes. */
export function recordFactDays(histories: Point[][], scheduled: (t: number) => boolean | null, nowMs: number) {
  const stored = loadFactDays()
  let changed = false
  const today = new Date(nowMs).setHours(0, 0, 0, 0)
  for (const start of [new Date(today - DAY / 2).setHours(0, 0, 0, 0), today]) {
    if (scheduled(start + DAY / 2) === null) continue
    const f = actualDay(histories, start, Math.min(nowMs, new Date(start + DAY * 1.5).setHours(0, 0, 0, 0)), scheduled)
    if (!f || JSON.stringify(stored[dayKey(start)]) === JSON.stringify(f.minutes)) continue
    stored[dayKey(start)] = f.minutes
    changed = true
  }
  if (!changed) return
  try {
    localStorage.setItem(KEY, JSON.stringify(stored))
  } catch {
    // Storage off or full: not kept.
  }
}

/** Keeps the week as the stations record and the schedule loads. */
export function watchFactDays(stations: () => Station[], days: () => ScheduleDays) {
  watch([() => stations().map((s) => s.history.value), days], ([histories, d]) => recordFactDays(histories, (t) => lightAt(d, t), Date.now()))
}

const WEEKDAY = new Intl.DateTimeFormat(locale, { weekday: 'short' })
const signed = (min: number) => (Math.abs(min) < 5 ? tr`як за графіком` : `${min > 0 ? '+' : '−'}${formatDuration(Math.abs(min))}`)

/** The last seven days kept, the newest first, and the week in a line. */
export function factWeek(days: Record<string, FactMinutes>, nowMs: number) {
  const today = new Date(nowMs).setHours(0, 0, 0, 0)
  const rows = []
  const sum = { off: 0, plan: 0, unknown: 0, outside: 0 }
  for (let i = 0; i < 7; i++) {
    const start = new Date(today - i * DAY + DAY / 2).setHours(0, 0, 0, 0) // by the calendar: a day with a clock change is one day
    const m = days[dayKey(start)]
    if (!m) continue
    sum.off += m.off
    sum.plan += m.plan
    sum.unknown += m.unknown
    sum.outside += m.outside ?? 0
    rows.push({
      key: dayKey(start),
      today: i === 0,
      day: i === 0 ? tr`сьогодні` : i === 1 ? tr`вчора` : `${WEEKDAY.format(start)} ${new Date(start).getDate()}`,
      plan: formatDuration(m.plan),
      fact: formatDuration(m.off),
      diff: signed(m.off - m.plan),
      unknown: m.unknown ? tr`без даних ${formatDuration(m.unknown)}` : '',
      outside: m.outside ? tr`поза графіком ${formatDuration(m.outside)}` : '',
    })
  }
  const d = sum.off - sum.plan
  const vs = Math.abs(d) < 5 ? tr`як за графіком` : d > 0 ? tr`на ${formatDuration(d)} довше` : tr`на ${formatDuration(-d)} коротше`
  const line = [
    tr`За тиждень: за графіком ${formatDuration(sum.plan)}, фактично ${formatDuration(sum.off)} — ${vs}`,
    sum.outside ? tr`поза графіком ${formatDuration(sum.outside)}` : '',
    sum.unknown ? tr`про ${formatDuration(sum.unknown)} даних немає` : '',
  ]
    .filter(Boolean)
    .join('; ')
  return { rows, line: `${line}.` }
}
