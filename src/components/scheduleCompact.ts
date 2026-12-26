// What a card of the schedule says in a line and what its pictures draw: pure, for the card with a choice of shows and what
// the site's own card shares with it.
import type { Battery, DayView, Forecast, Need } from '../devices/core/hourly'
import { clock, dayClock } from '../devices/core/runway'
import { when } from '../devices/core/scenarios'

export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** Midnight after a day's start, by the calendar: a day has 23 or 25 hours when the clocks change. */
export const dayEndOf = (start: number) => new Date(start).setDate(new Date(start).getDate() + 1)

/**
 * Where a moment falls in its day, %, by the clock, not by the time gone by: the columns are the 24 hours of the clock,
 * also on the days it is moved (by elapsed time an outage at 08:00 would sit under 07:00 the day the clocks go forward).
 */
export function dayPos(t: number, start: number): number {
  if (t <= start) return 0
  if (t >= dayEndOf(start)) return 100
  const d = new Date(t)
  return ((d.getHours() * 60 + d.getMinutes()) / 1440) * 100
}

/**
 * The outages of a day as bands of its picture, % of the day, to be named over them. title: the % a name takes there; last:
 * it would run past the day's end, so it ends with the day; near: two of them do not both fit, and line, all in one row
 * without the words «Без світла», is shown instead.
 */
export function bandsOf(day: DayView, title = 12.5) {
  const pos = (t: number) => dayPos(t, day.start)
  const last = (from: number) => pos(from) > 98.5 - title
  const named = [day.unknown ?? [], day.outages].flat()
  return {
    bands: day.outages.map((o) => ({ from: pos(o.from), to: pos(o.to), title: o.title, times: o.times, last: last(o.from) })),
    near: named.some((o, i) => i > 0 && (last(o.from) ? pos(named[i - 1].from) > 100 - 2 * title : pos(o.from) - pos(named[i - 1].from) < title)),
    line: day.outages.map((o) => o.times).filter(Boolean).join(', '),
  }
}

const HALF_HOUR = 30 * 60_000
/** light: by the halves of the hour, as the schedule goes (null: nobody knows); label: the charge as a number, title: the hour in words. */
export type HourCell = { t: number; hour: string; light: [boolean | null, boolean | null]; soc: number | null; fore: boolean; empty: boolean; label: string; title: string }
export function hourCells(day: DayView, now: number): HourCell[] {
  return day.hours.map((h, i) => {
    const lit = (t: number) => (day.unknown && t >= day.unknown.from && t < day.unknown.to ? null : !day.outages.some((o) => o.from <= t && t < o.to))
    const light: HourCell['light'] = [lit(h.t), lit(h.t + HALF_HOUR)]
    const hour = String(i).padStart(2, '0')
    const fore = h.t > now
    const till = light[0] === light[1] ? '' : ` до ${clock(new Date(h.t + HALF_HOUR))}`
    const charge = h.soc === null ? (fore ? 'заряд не рахую' : 'немає даних про заряд') : `${fore ? '≈ ' : ''}${h.soc} %${h.empty ? ', станція розряджена' : ''}`
    return {
      t: h.t, hour, light, soc: h.soc, fore, empty: h.empty,
      label: h.soc === null ? '—' : `${fore ? '≈' : ''}${h.soc}`,
      title: `${hour}:00 — ${light[0] === null ? 'невідомо, чи буде світло' : light[0] ? 'світло є' : 'без світла'}${till}, ${charge}`,
    }
  })
}

/** The charge hour by hour, for who hears the picture and does not see it. */
export const sayCharge = (cells: HourCell[]) => `Заряд: ${cells.map((c) => `${c.hour}:00 — ${c.soc === null ? 'немає' : `${c.label} %`}`).join(', ')}.`

/** A stretch of light, of an outage or (null) of hours nobody knows; open: what is known ends here, not the light or the outage. */
export type Run = { from: number; to: number; light: boolean | null; open: boolean }
/** The days published as one row of runs, joined over midnight. */
export function lightRuns(days: DayView[]): Run[] {
  const runs: Run[] = []
  const add = (from: number, to: number, light: Run['light']) => {
    const last = runs.at(-1)
    if (from >= to) return
    if (last?.light === light) last.to = to
    else runs.push({ from, to, light, open: false })
  }
  let t = days[0]?.start ?? 0
  for (const d of days)
    for (const o of [...(d.unknown ? [{ ...d.unknown, light: null }] : []), ...d.outages.map((o) => ({ ...o, light: false }))]) {
      add(t, o.from, true)
      add(o.from, o.to, o.light)
      t = o.to
    }
  if (days.length) add(t, dayEndOf(days.at(-1)!.start), true)
  runs.forEach((r, i) => (r.open = i === runs.length - 1 || runs[i + 1].light === null))
  return runs
}

/** A point of the charge over the day: across, % of the day; up, % of the charge. */
export type Point = [number, number]
/**
 * The charge as a line. past: broken where nobody recorded; ahead: the forecast, from now to the day's end (to 23:00 with
 * the next day not published); at: now; back: when the light returns, null while there is light.
 */
export function chargeLine(day: DayView, now: number, f: Forecast): { past: Point[][]; ahead: Point[]; at: Point | null; back: Point | null } {
  const end = dayEndOf(day.start)
  const x = (t: number) => dayPos(t, day.start)
  const at: Point | null = day.start <= now && now < end && f.socNow !== null ? [x(now), f.socNow] : null

  const past: Point[][] = []
  let going = false
  for (const h of day.hours.filter((h) => h.t <= now)) {
    if (h.soc !== null) {
      if (!going) past.push([])
      past.at(-1)!.push([x(h.t), h.soc])
    }
    going = h.soc !== null
  }
  if (at && going) past.at(-1)!.push(at)

  const run = lightRuns(f.days).find((r) => r.from <= now && now < r.to)
  const back: Point | null = run?.light === false && !run.open && f.socNext !== null && run.to > day.start && run.to <= end ? [x(run.to), f.socNext] : null
  const ahead = day.hours.flatMap((h): Point[] => (h.t > now && h.soc !== null ? [[x(h.t), h.soc]] : []))
  const midnight = f.days.find((d) => d.start === end)?.hours[0].soc ?? null
  if (ahead.length && midnight !== null) ahead.push([100, midnight])
  // Back at the half hour, the line turns between two hours.
  if (back && !ahead.some((p) => p[0] === back[0])) ahead.push(back)
  ahead.sort((a, b) => a[0] - b[0])
  if (at && ahead.length) ahead.unshift(at)
  return { past, ahead, at, back }
}

/** With no hours to show: loading, failed, emergency outages, or no such queue; '' when there are some. */
export function scheduleProblem(state: string, queue: string, fetched: boolean, hasDays: boolean): string {
  if (state === 'no-queue') return `У графіку ДнЕМ немає черги ${queue}.`
  if (hasDays) return ''
  if (state === 'error') return 'Не вдалося завантажити графік. Спробую знову за 15 хв.'
  if (state === 'emergency') return 'Діють екстрені відключення — графіка зараз немає, світло можуть вимкнути будь-коли.'
  return fetched ? 'Графіка на сьогодні ще немає.' : 'Завантажую графік…'
}

/**
 * Why there is no charge ahead. known: a station was connected here once; a new visitor has none to be off line. lost: the
 * day shown is one nobody knows the light of.
 */
export function chargeWhy(charge: Forecast['charge'], known: boolean, many: boolean, lost = false): string {
  if (charge === 'ok') return lost ? 'Заряд на завтра не рахую, поки невідомо, коли повернеться світло.' : ''
  if (!known) return 'Підключіть станцію — і тут буде її заряд по годинах.'
  return charge === 'offline'
    ? `${many ? 'Жодна станція не на зв’язку' : 'Станція не на зв’язку'} з сайтом — тому заряд далі не рахую. Підключіть її, і він з’явиться тут.`
    : 'Ще не знаю, скільки станція бере сама, — заряд далі порахую після першого відключення, яке побачить сайт.'
}

/** A station switched off keeps the charge the site saw last: when that was, so it is not taken for the charge now. */
export function seenNote(batteries: Pick<Battery, 'name' | 'seenAt'>[], now: number): string {
  const old = batteries.filter((b) => b.seenAt !== undefined)
  if (!old.length) return ''
  if (batteries.length === 1) return `Заряд — яким сайт бачив станцію ${when(old[0].seenAt!, now)}.`
  return `Заряд — яким його бачив сайт: ${old.map((b) => `«${b.name}» ${when(b.seenAt!, now)}`).join(', ')}.`
}

/** The next outage of «На кожне відключення»: not the one going on. */
export const nextNeed = (f: Forecast): Need | null => f.needs.find((n) => !n.now) ?? null

/**
 * The card in three lines: the light now and until when, the charge now and at that moment (✓ — it will last the outage;
 * ok null: no outage to say it of, the charge alone), the first outage it will not last. what, till: the title in its halves,
 * «Світло є» and «до 17:00»; dark: without light; short: the outage warn is about.
 */
export type CompactStatus = { title: string; what: string; till: string; dark: boolean; pill: { text: string; ok: boolean | null } | null; warn: string | null; short: Need | null }
export function compactStatus(f: Forecast, now: number): CompactStatus {
  const outages = f.days.flatMap((d) => d.outages)
  const i = outages.findIndex((o) => o.from <= now && now < o.to)
  let till = outages.find((o) => o.from > now)?.from
  if (i >= 0) {
    // Cut at midnight, it goes on in the next day; at the end of the last day published nobody knows until when.
    till = outages[i + 1]?.from === outages[i].to ? outages[i + 1].to : outages[i].to
    if (till === dayEndOf(f.days.at(-1)!.start) || f.days.some((d) => d.unknown?.from === till)) till = undefined
  }
  // No station on line sees the grid: the light is only what the schedule says.
  const planned = f.charge === 'offline' || f.seenAt !== null ? 'за графіком ' : ''
  const short = f.needs.find((n) => !n.ok) ?? null
  const dark = i >= 0
  const what = cap(`${planned}${dark ? 'без світла' : 'світло є'}`)
  const until = till === undefined ? '' : `до ${dayClock(new Date(till), now)}`
  return {
    title: [what, until].filter(Boolean).join(' '), what, till: until, dark, short,
    pill: f.socNow === null ? null
      : f.verdict && f.socNext !== null ? { text: `${f.socNow} % → ≈ ${f.socNext} % ${f.verdict.ok ? '✓' : '✗'}`, ok: f.verdict.ok }
      : { text: `${f.socNow} %`, ok: null },
    warn: short && `${cap(short.span)} — ${short.tip}`,
  }
}
