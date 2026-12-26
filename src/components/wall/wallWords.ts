// What the blocks of Halcyon's wall say: pure, from the stations and the schedule.
import type { DayView } from '../../devices/core/hourly'
import { ago, homeOverview, type HomeStats, type Input } from '../../devices/core/overview'
import { atClock, clock, dayClock, formatDuration, runwayOf, vsPowerReturn } from '../../devices/core/runway'
import { lightRuns } from '../scheduleCompact'

const MIN = 60_000
const TWO_DAYS = 48 * 60
const LOW = 20 // %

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
/** A phrase cut at its time, to be set bold. */
export function cutAt(phrase: string, time: string): { before: string; time: string; after: string } {
  const i = phrase.indexOf(time)
  return { before: phrase.slice(0, i), time, after: phrase.slice(i + time.length) }
}

/** scheduled: the return is the schedule's, not typed in by the user. */
export function wallHead(p: { list: Input[]; days: DayView[]; scheduled: boolean }): WallHead {
  const { banner, since } = homeOverview(p.list)
  const { tone } = banner
  if (tone === 'none') return { tone, badge: null, title: banner.title, long: null, next: null, text: banner.text.replace(/ %/g, '\u00a0%') }
  const { now, returnAt } = p.list[0]
  const long = since === null ? null : formatDuration(Math.floor((now - since) / MIN))
  const next = (before: string, t: number, after: string) => cutAt(`${before} ${atClock(new Date(t), now)}${after}`, clock(new Date(t)))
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

/** tone: what the dial is lit with; low: little left; warn: it will not last till the light. */
export type WallStation = { name: string; soc: number | null; tone: 'off' | 'charge' | 'idle' | 'old'; low: boolean; main: string; sub: string; warn: string | null }
export function wallStation(i: Input, name: string): WallStation {
  const s = i.status
  const soc = s && Math.round(s.soc)
  const say = (tone: WallStation['tone'], main: string, sub: string, warn: string | null = null) => ({ name, soc, tone, low: tone === 'off' && soc! <= LOW, main, sub, warn })
  const linking = i.state === 'connecting' || i.state === 'reconnecting'
  if (!s) return linking ? say('old', 'підключення…', '') : say('old', 'не підключено', 'підключіть станцію')
  if (i.state !== 'connected') return say('old', i.state === 'idle' ? 'не підключено' : 'немає зв’язку', i.lastUpdate === null ? '' : `дані ${ago(i)}`)

  const r = runwayOf(s, i.now)
  const grid = s.gridHz > 0
  if (r.kind === 'discharging') {
    const short = i.returnAt !== null && !grid && !vsPowerReturn(r.minutesLeft, s.outTotal, i.now, i.returnAt).reaches
    return say('off', r.minutesLeft > TWO_DAYS ? 'вистачить понад 2 доби' : `вистачить до ${dayClock(r.until, i.now)}`, `віддає ${s.outTotal} W`, short ? 'сяде раніше за світло' : null)
  }
  const limit = i.settings?.chargeLimit ?? 100
  if (r.kind === 'charging') {
    const by = r.minutesToFull > TWO_DAYS ? 'за понад 2 доби' : atClock(r.fullAt, i.now)
    const till = r.balancing ? 'закінчить' : limit < 100 ? `до ${limit} %` : 'повна'
    return say('charge', r.balancing ? 'вирівнює комірки' : 'заряджається', `${grid ? '' : 'від сонця · '}${till} ${by} · +${s.inTotal} W`)
  }
  if (grid) return s.soc >= limit ? say('charge', 'заряджена', 'живиться від мережі') : say('idle', 'не заряджається', 'живиться від мережі')
  if (s.outTotal) return say('idle', 'не розряджається', `${s.inTotal ? 'від сонця · ' : ''}віддає ${s.outTotal} W`)
  return s.floor !== undefined && s.soc <= s.floor ? say('off', 'розряджена', 'нічого не віддає') : say('idle', 'не розряджається', 'нічого не віддає')
}

/** Without light what they give comes first, with it what they take. */
export function wallFlow(stats: HomeStats, tone: 'off' | 'on' | 'none', count: number): { verb: string; w: number }[] {
  const many = count > 1
  const parts = [{ verb: many ? 'віддають' : 'віддає', w: stats.useW }, { verb: many ? 'отримують' : 'отримує', w: stats.inW }]
  if (tone === 'on') parts.reverse()
  return [{ ...parts[0], verb: `${many ? 'Станції' : 'Станція'} ${parts[0].verb}` }, parts[1]]
}
