// The schedule on a day with nothing to fear: when that is, what the card says of it, and where the sun stands for the
// picture (CalmDay). Pure.
import type { Forecast } from '../../../devices/core/hourly'
import { lightAt, type ScheduleDays } from '../../../devices/core/schedule'
import { bandsOf } from '../../scheduleCompact'
import { tr } from '../../../i18n/tr'

const HOUR = 3_600_000

/**
 * only: when tomorrow's outage named in the note starts, being the only one; soon: tomorrow's outage is near; seen: a
 * station sees the light, it is not the schedule's word alone.
 */
export type Calm = { title: string; note: string; only: number | null; soon: boolean; seen: boolean }
/**
 * The light stays till midnight: nothing off and nothing unknown is left of today. null — it does not, or nobody can
 * promise it. offPlan: the light now is not as the schedule has it; wasOff: the stations saw an outage today.
 */
export function calmDay(f: Forecast, now: number, o: { offPlan: boolean; wasOff: boolean }): Calm | null {
  const [today, tomorrow] = f.days
  if (!today || o.offPlan || today.outages.some((x) => x.to > now) || today.hours.some((h) => h.t + HOUR > now && h.light === null)) return null
  const next = tomorrow?.outages[0]
  const seen = f.charge !== 'offline' && f.seenAt === null
  return {
    seen,
    title: seen ? tr`Світло є до кінця дня` : tr`За графіком світло є до кінця дня`,
    note: next ? tr`Завтра без світла ${bandsOf(tomorrow).line}`
      : today.outages.length || o.wasOff ? tr`На сьогодні відключення позаду`
      : tomorrow && !tomorrow.unknown ? tr`Сьогодні й завтра без відключень` : tr`Сьогодні без відключень`,
    only: tomorrow?.outages.length === 1 ? tomorrow.outages[0].from : null,
    soon: !!next && next.from - now < 3 * HOUR,
  }
}

/** Since when there is light by the schedule, for two hours after an outage of it; null otherwise. */
export function dueSince(days: ScheduleDays, now: number): number | null {
  const half = Math.floor(now / (HOUR / 2)) * (HOUR / 2)
  for (let t = half; now - t <= 2 * HOUR && lightAt(days, t); t -= HOUR / 2) if (lightAt(days, t - HOUR / 2) === false) return t
  return null
}

// ponytail: Dnipro, as the schedule is; within some minutes, which a picture does not show.
const [LAT, LON] = [48.46, 35.05]
/** Sunrise and sunset of the day a moment is in. */
export function sunTimes(t: number): { rise: number; set: number } {
  const d = new Date(t)
  const rad = Math.PI / 180
  const midnight = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())
  const n = (midnight - Date.UTC(d.getFullYear(), 0, 0)) / (24 * HOUR)
  const tilt = -23.44 * rad * Math.cos(((n + 10) * 2 * Math.PI) / 365)
  const b = ((n - 81) * 2 * Math.PI) / 364
  const ahead = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b) // minutes the sun is ahead of the clock
  const noon = midnight + 12 * HOUR - (LON * 4 + ahead) * 60_000
  const half = Math.acos((Math.sin(-0.833 * rad) - Math.sin(LAT * rad) * Math.sin(tilt)) / (Math.cos(LAT * rad) * Math.cos(tilt))) / rad / 15
  return { rise: noon - half * HOUR, set: noon + half * HOUR }
}
