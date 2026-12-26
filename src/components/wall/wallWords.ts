// What the blocks of Halcyon's wall say: pure, from the stations and the schedule.
import type { DayView } from '../../devices/core/hourly'
import { ago, homeOverview, type HomeStats, type Input } from '../../devices/core/overview'
import { atClock, clock, dayClock, formatDuration, runwayOf, vsPowerReturn } from '../../devices/core/runway'
import { lightRuns } from '../scheduleCompact'
import { tr } from '../../i18n/tr'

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
  const next = (t: number, say: (at: string) => string) => cutAt(say(atClock(new Date(t), now)), clock(new Date(t)))
  if (tone === 'off') {
    const at = returnAt?.getTime() ?? null
    const left = at === null ? '' : formatDuration((at - now) / MIN)
    return {
      tone, badge: p.list.length > 1 ? tr`Від станцій` : tr`Від станції`, title: tr`Світла немає`, long,
      next: at === null ? null : next(at, (by) => (p.scheduled ? tr`За графіком повернеться ${by} — ще ${left}` : tr`Обіцяють повернути ${by} — ще ${left}`)),
      text: at === null ? tr`Коли повернеться — невідомо` : null,
    }
  }
  const ahead = lightRuns(p.days).filter((r) => r.to > now)
  const dark = ahead.find((r) => r.light === false && r.from > now)
  const lasts = dark && formatDuration((dark.to - dark.from) / MIN)
  return {
    tone, badge: tr`Від мережі`, title: tr`Світло є`, long,
    next: dark ? next(dark.from, (at) => (dark.open ? tr`Наступне відключення — ${at}` : tr`Наступне відключення — ${at}, на ${lasts}`)) : null,
    text: dark || !ahead.length || ahead.some((r) => r.light === null) ? null
      : p.days.length > 1 ? tr`До кінця завтра відключень за графіком немає` : tr`До кінця дня відключень за графіком немає`,
  }
}

/** tone: what the dial is lit with; low: little left; warn: it will not last till the light. */
export type WallStation = { name: string; soc: number | null; tone: 'off' | 'charge' | 'idle' | 'old'; low: boolean; main: string; sub: string; warn: string | null }
export function wallStation(i: Input, name: string): WallStation {
  const s = i.status
  const soc = s && Math.round(s.soc)
  const say = (tone: WallStation['tone'], main: string, sub: string, warn: string | null = null) => ({ name, soc, tone, low: tone === 'off' && soc! <= LOW, main, sub, warn })
  const linking = i.state === 'connecting' || i.state === 'reconnecting'
  if (!s) return linking ? say('old', tr`підключення…`, '') : say('old', tr`не підключено`, tr`підключіть станцію`)
  if (i.state !== 'connected') return say('old', i.state === 'idle' ? tr`не підключено` : tr`немає зв’язку`, i.lastUpdate === null ? '' : tr`дані ${ago(i)}`)

  const r = runwayOf(s, i.now)
  const grid = s.gridHz > 0
  if (r.kind === 'discharging') {
    const short = i.returnAt !== null && !grid && !vsPowerReturn(r.minutesLeft, s.outTotal, i.now, i.returnAt).reaches
    return say('off', r.minutesLeft > TWO_DAYS ? tr`вистачить понад 2 доби` : tr`вистачить до ${dayClock(r.until, i.now)}`, tr`віддає ${s.outTotal} W`, short ? tr`сяде раніше за світло` : null)
  }
  const limit = i.settings?.chargeLimit ?? 100
  if (r.kind === 'charging') {
    const by = r.minutesToFull > TWO_DAYS ? tr`за понад 2 доби` : atClock(r.fullAt, i.now)
    const till = r.balancing ? tr`закінчить ${by}` : limit < 100 ? tr`до ${limit} % ${by}` : tr`повна ${by}`
    return say('charge', r.balancing ? tr`вирівнює комірки` : tr`заряджається`, [grid ? '' : tr`від сонця`, till, `+${s.inTotal} W`].filter(Boolean).join(' · '))
  }
  if (grid) return s.soc >= limit ? say('charge', tr`заряджена`, tr`живиться від мережі`) : say('idle', tr`не заряджається`, tr`живиться від мережі`)
  if (s.outTotal) return say('idle', tr`не розряджається`, [s.inTotal ? tr`від сонця` : '', tr`віддає ${s.outTotal} W`].filter(Boolean).join(' · '))
  return s.floor !== undefined && s.soc <= s.floor ? say('off', tr`розряджена`, tr`нічого не віддає`) : say('idle', tr`не розряджається`, tr`нічого не віддає`)
}

/** Without light what they give comes first, with it what they take. */
export function wallFlow(stats: HomeStats, tone: 'off' | 'on' | 'none', count: number): { verb: string; w: number }[] {
  const many = count > 1
  const [out, into] = [stats.useW, stats.inW]
  return tone === 'on'
    ? [{ verb: many ? tr`Станції отримують` : tr`Станція отримує`, w: into }, { verb: many ? tr`віддають` : tr`віддає`, w: out }]
    : [{ verb: many ? tr`Станції віддають` : tr`Станція віддає`, w: out }, { verb: many ? tr`отримують` : tr`отримує`, w: into }]
}
