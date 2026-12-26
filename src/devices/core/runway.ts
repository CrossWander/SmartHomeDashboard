import type { Reading } from './types'
import { tr } from '../../i18n/tr'
import { locale } from '../../i18n/lang'

export type Runway =
  | { kind: 'discharging'; minutesLeft: number; until: Date }
  | { kind: 'charging'; minutesToFull: number; fullAt: Date; balancing?: boolean }
  | { kind: 'idle' }

const MIN = 60_000

/** The share of the charge that is above the discharge limit: under it the station feeds its outputs no more. */
export const usable = (s: Reading) => (s.floor !== undefined && s.soc > s.floor ? (s.soc - s.floor) / s.soc : 1)

export function runwayOf(s: Reading, nowMs: number): Runway {
  if (s.floor !== undefined && s.soc <= s.floor && !s.outTotal && !s.inTotal) return { kind: 'idle' } // at the limit, all is off
  // Nothing in and no grid: the battery feeds the station itself (sockets on with nothing plugged in), however little goes out.
  const drains = s.outTotal > s.inTotal || (s.inTotal === 0 && s.gridHz === 0 && s.acIn === 0 && s.minutesLeft < 0xffff)
  const left = s.minutesLeft * usable(s)
  if (left > 0 && drains) return { kind: 'discharging', minutesLeft: left, until: new Date(nowMs + left * MIN) }
  if (s.minutesToFull > 0 && s.inTotal > s.outTotal)
    return { kind: 'charging', minutesToFull: s.minutesToFull, fullAt: new Date(nowMs + s.minutesToFull * MIN), ...(s.balancing && { balancing: true }) }
  return { kind: 'idle' }
}

/** Next occurrence of "HH:MM" — today, or tomorrow if that time has passed. */
export function parseClock(hhmm: string, nowMs: number): Date {
  const [h, m] = hhmm.split(':').map(Number)
  const d = new Date(nowMs)
  d.setHours(h, m, 0, 0)
  if (d.getTime() < nowMs) d.setDate(d.getDate() + 1)
  return d
}

/** Stored form of "power returns at HH:MM": remembers the exact moment, so it expires once passed. */
export function rememberReturn(hhmm: string, nowMs: number): string {
  return hhmm ? JSON.stringify({ hhmm, at: parseClock(hhmm, nowMs).getTime() }) : ''
}

export function restoreReturn(stored: string | null, nowMs: number): string {
  try {
    const { hhmm, at } = JSON.parse(stored ?? '')
    return typeof hhmm === 'string' && at > nowMs ? hhmm : ''
  } catch {
    return ''
  }
}

/**
 * Will the battery last until power returns, and what load would make it last.
 * lossW: what the station spends itself (`forecastDraw`); it stays when the load drops, so it comes off the answer.
 */
export function vsPowerReturn(minutesLeft: number, outW: number, nowMs: number, returnAt: Date, lossW = 0) {
  const minutesToReturn = (returnAt.getTime() - nowMs) / MIN
  const marginMin = Math.round(minutesLeft - minutesToReturn)
  // The energy left spread over the time to the return; minutes·W over minutes keeps it exact (no 239,999… → 230).
  const maxLoadW = Math.floor(((minutesLeft * (outW + lossW)) / minutesToReturn - lossW) / 10) * 10
  return { reaches: marginMin >= 0, marginMin, maxLoadW }
}

export function formatDuration(min: number): string {
  const all = Math.round(min) // rounded first: 119.7 is «2 год», not «1 год 60 хв»
  const h = Math.floor(all / 60)
  const m = all % 60
  if (!h) return tr`${m} хв`
  return m ? tr`${h} год ${m} хв` : tr`${h} год`
}

const HM = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }) // one formatter, reused: building one per call is slow on phones
export const clock = (d: Date) => HM.format(d)

const TWO_DAYS_MIN = 48 * 60

const daysAhead = (d: Date, nowMs: number) => {
  const midnight = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  return Math.round((midnight(d) - midnight(new Date(nowMs))) / 86_400_000)
}
/** The word of a day ahead; '' for today. */
export const aheadDay = (d: Date, nowMs: number) => ['', tr`завтра`, tr`післязавтра`][daysAhead(d, nowMs)] ?? ''

/** "15:20", "завтра 09:40" or "післязавтра 22:00" — a bare time must never mean another day. */
export const dayClock = (d: Date, nowMs: number) => [aheadDay(d, nowMs), clock(d)].filter(Boolean).join(' ')
/** «о 14:00», «завтра о 01:00». */
export function atClock(d: Date, nowMs: number): string {
  const t = clock(d)
  return [tr`о ${t}`, tr`завтра о ${t}`, tr`післязавтра о ${t}`][daysAhead(d, nowMs)] ?? tr`о ${t}`
}
/** «близько 16:05», «завтра близько 02:10». */
export function nearClock(d: Date, nowMs: number): string {
  const t = clock(d)
  return [tr`близько ${t}`, tr`завтра близько ${t}`, tr`післязавтра близько ${t}`][daysAhead(d, nowMs)] ?? tr`близько ${t}`
}

/**
 * The big answer on the station screen; null when the battery is neither used nor charged. limit: the charge limit, %.
 * long: past two days, with no clock in value; by: value in a sentence, «завтра о 09:40» or «за понад 2 доби». The value goes
 * on with the label, so the label of a charge ends in no «о»: it may be «завтра 06:00» or «за понад 2 доби».
 */
export function headline(r: Runway, nowMs: number, limit = 100): { label: string; value: string; long: boolean; by: string } | null {
  if (r.kind === 'idle') return null
  const [minutes, at] = r.kind === 'discharging' ? [r.minutesLeft, r.until] : [r.minutesToFull, r.fullAt]
  const long = minutes > TWO_DAYS_MIN
  const by = long ? tr`за понад 2 доби` : atClock(at, nowMs)
  const said = { value: !long ? dayClock(at, nowMs) : r.kind === 'charging' ? by : tr`понад 2 доби¦вистачить`, long, by }
  if (r.kind === 'discharging') return { label: long ? tr`Заряду вистачить` : tr`Заряду вистачить до`, ...said }
  return { label: r.balancing ? tr`Вирівнює комірки — закінчить` : limit < 100 ? tr`Заряджається — дійде до ${limit} %` : tr`Заряджається — буде повною`, ...said }
}
