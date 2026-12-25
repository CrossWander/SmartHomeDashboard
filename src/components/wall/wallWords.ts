// What the blocks of Halcyon's wall say: pure, from the stations and the schedule.
import type { DayView } from '../../devices/core/hourly'
import { homeOverview, type Input } from '../../devices/core/overview'
import { dayClock, formatDuration } from '../../devices/core/runway'
import { lightRuns } from '../scheduleCompact'

const MIN = 60_000

/** next: when the light changes, its time apart to be set bold; text: what is said when there is no such moment. */
export type WallHead = {
  tone: 'off' | 'on' | 'none'
  badge: string | null
  title: string
  /** How long it has been so; null when not known. */
  long: string | null
  next: { before: string; time: string; after: string } | null
  text: string | null
}
/** scheduled: the return is the schedule's, not typed in by the user. */
export function wallHead(p: { list: Input[]; days: DayView[]; scheduled: boolean }): WallHead {
  const { banner, since } = homeOverview(p.list)
  const { tone } = banner
  if (tone === 'none') return { tone, badge: null, title: banner.title, long: null, next: null, text: banner.text.replace(/ %/g, '\u00a0%') }
  const { now, returnAt } = p.list[0]
  const long = since === null ? null : formatDuration(Math.floor((now - since) / MIN))
  const next = (before: string, t: number, after: string) => {
    const [, day, time] = dayClock(new Date(t), now).match(/^(\D*)(.*)$/)!
    return { before: `${before} ${day}о `, time, after }
  }
  if (tone === 'off') {
    const at = returnAt?.getTime() ?? null
    return {
      tone, badge: p.list.length > 1 ? 'Від станцій' : 'Від станції', title: 'Світла немає', long,
      next: at === null ? null : next(p.scheduled ? 'За графіком повернеться' : 'Обіцяють повернути', at, ` — ще ${formatDuration((at - now) / MIN)}`),
      text: at === null ? 'Коли повернеться — невідомо' : null,
    }
  }
  const ahead = lightRuns(p.days).filter((r) => r.to > now)
  const dark = ahead.find((r) => r.light === false && r.from > now)
  return {
    tone, badge: 'Від мережі', title: 'Світло є', long,
    next: dark ? next('Наступне відключення —', dark.from, dark.open ? '' : `, на ${formatDuration((dark.to - dark.from) / MIN)}`) : null,
    text: dark || !ahead.length || ahead.some((r) => r.light === null) ? null : `До кінця ${p.days.length > 1 ? 'завтра' : 'дня'} відключень за графіком немає`,
  }
}
