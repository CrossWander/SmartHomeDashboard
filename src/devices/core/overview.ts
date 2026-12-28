import { computed, onMounted, onUnmounted, ref } from 'vue'
import { forecastDraw, steadyOutW, storedKWh } from './energy'
import { SHORT_OF_RETURN, attentionOf, healthOf } from './health'
import { stationName } from './name'
import { returnMoment } from './powerReturn'
import type { Reading, StationSettings } from './types'
import { atClock, clock, dayClock, formatDuration, runwayOf, vsPowerReturn } from './runway'
import { ctxOf, gridSince, litSince } from './scenarios'
import { useSchedule } from './schedule'
import type { ConnState, Station } from './station'
import { useStation, useStations } from './stations'
import { locale } from '../../i18n/lang'
import { num, plural, tr } from '../../i18n/tr'

// What the home overview ("Огляд дому") says, worked out from the stations there are.

export interface Input {
  status: Reading | null
  settings: StationSettings | null
  state: ConnState
  now: number
  lastUpdate: number | null
  /** Start of the current outage from the minute history; null when unknown. */
  offSince: number | null
  /** When the light came back, as far as the station can tell (litSince). */
  onSince?: number | null
  /** When the power is due back by the schedule the user typed in. */
  returnAt: Date | null
  deviceName?: string | null
  /** No station yet: the new visitor's one-to-be, not connected even once. */
  blank?: boolean
  /** The name the user gave the station; the model until then. */
  name: string
  capacityWh: number
}

const MIN = 60_000
const DAY_MONTH = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' })
/** «о 14:05», «вчора о 14:05», «27 листопада о 14:05»: data from the cloud can be days old. */
function seenAt(t: number, nowMs: number): string {
  const d = new Date(t)
  const days = Math.round((new Date(nowMs).setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 86_400_000)
  return days === 0 ? tr`о ${clock(d)}` : days === 1 ? tr`вчора о ${clock(d)}` : tr`${DAY_MONTH.format(d)} о ${clock(d)}`
}
const TWO_DAYS = 48 * 60
export const ago = (i: Input) => {
  const min = i.lastUpdate === null ? null : Math.floor((i.now - i.lastUpdate) / MIN)
  return min === null ? null : min < 1 ? tr`щойно` : tr`${formatDuration(min)} тому`
}

// Past two days a bare time would be of some later day: as headline() does.
const fullBy = (min: number, at: Date, nowMs: number) => (min > TWO_DAYS ? tr`за понад 2 доби` : atClock(at, nowMs))

/** title: whole; head and rest: its halves, for a page that sets the first one alone. */
export type Banner = { tone: 'off' | 'on' | 'none'; title: string; head: string; rest: string | null; text: string }
const bannerOf = (tone: Banner['tone'], head: string, text: string, rest: string | null = null): Banner => ({ tone, title: rest ? `${head} — ${rest}` : head, head, rest, text })

const darkFor = (since: number | null, now: number) => (since === null ? tr`Світла немає` : tr`Світла немає ${formatDuration(Math.floor((now - since) / MIN))}`)
const backBy = (at: Date, now: number) => tr`За графіком світло повернеться ~${dayClock(at, now)}.`

/** The banner at the top: is there power, and for how long the house is covered. */
export function homeBanner(i: Input): Banner {
  const s = i.status
  if (!s) {
    if (i.state === 'unsupported')
      return bannerOf('none', tr`Цей браузер не підтримує Bluetooth`, tr`Відкрийте сайт у Chrome або Edge (комп’ютер, Android) чи в Bluefy (iPhone).`)
    if (i.blank && i.state === 'idle')
      return bannerOf('none', tr`Станцій ще немає`, tr`Додайте станцію — тут буде видно, чи є світло і на скільки вистачить заряду.`)
    const linking = i.state === 'connecting' || i.state === 'reconnecting'
    return bannerOf('none', linking ? tr`Підключення до станції…` : tr`Станцію не підключено`, tr`Підключіть станцію — тут буде видно, чи є світло і на скільки вистачить заряду.`)
  }
  if (i.state !== 'connected')
    return bannerOf('none', i.state === 'idle' ? tr`Станцію не підключено` : tr`Немає зв’язку зі станцією`, i.lastUpdate === null ? tr`Даних ще немає.` : tr`Останні дані ${seenAt(i.lastUpdate, i.now)}: заряд ${num(s.soc)} %.`)
  const r = runwayOf(s, i.now)
  if (s.gridHz === 0) {
    const text =
      r.kind === 'discharging'
        ? r.minutesLeft > TWO_DAYS ? tr`Заряду вистачить понад 2 доби.` : tr`Заряду вистачить приблизно на ${formatDuration(r.minutesLeft)} — до ${dayClock(r.until, i.now)}.`
        : r.kind === 'charging' ? tr`Станція заряджається від сонця: ${s.inTotal} W.` : tr`Станція нічого не віддає.`
    return bannerOf('off', darkFor(i.offSince, i.now), i.returnAt ? `${text} ${backBy(i.returnAt, i.now)}` : text, tr`дім працює від станції`)
  }
  const limit = i.settings?.chargeLimit ?? 100
  if (r.kind === 'charging') {
    const by = fullBy(r.minutesToFull, r.fullAt, i.now)
    return bannerOf('on', tr`Світло є`, limit < 100 ? tr`Дійде до ${limit} % ${by}.` : tr`Буде повною ${by}.`, tr`станція заряджається`)
  }
  if (s.soc >= limit) return bannerOf('on', tr`Світло є`, tr`Прилади живляться від мережі.`, tr`станція заряджена`)
  return bannerOf('on', tr`Світло є`, tr`Прилади живляться від мережі, станція не заряджається.`)
}

export type Attention = { tone: 'warn' | 'err'; title: string; text: string }

/** "Потребує уваги": what to look at now. who: how the titles name the station — by its name when there are several. */
export function attentionList(i: Input, who = tr`Станція¦підмет`): Attention[] {
  const s = i.status
  if (!s) return []
  // Old numbers are not judged as if current: only the lost link is said.
  if (i.state === 'reconnecting' || (i.state === 'connecting' && i.lastUpdate !== null))
    return [{ tone: 'err', title: tr`${who} не на зв’язку`, text: tr`Дані ${ago(i)}. Сайт перепідключається сам.` }]
  if (i.state !== 'connected') return [] // disconnected on purpose
  // The station's own faults first, each on its own: the header has room for one.
  const faults: Attention[] = (s.faults ?? []).map((text) => ({ tone: 'err', title: tr`${who} повідомляє про помилку`, text }))
  const reason = attentionOf(s, i.settings, i.now, i.returnAt)
  if (!reason) return faults
  const r = runwayOf(s, i.now)
  if (reason.startsWith(SHORT_OF_RETURN) && r.kind === 'discharging' && i.returnAt) {
    const vs = vsPowerReturn(r.minutesLeft, steadyOutW(s), i.now, i.returnAt, forecastDraw(s, i.capacityWh)?.lossW)
    const fix = vs.maxLoadW < 10 ? tr`Дотягнути не вийде навіть без навантаження.` : tr`Щоб дотягнути, навантаження має бути до ${vs.maxLoadW} W (зараз ${s.outTotal} W).`
    return [...faults, { tone: 'warn', title: tr`${who} сяде раніше, ніж дадуть світло`, text: tr`Вистачить до ${dayClock(r.until, i.now)}, світло ~${dayClock(i.returnAt, i.now)}. ${fix}` }]
  }
  return [...faults, { tone: 'warn', title: tr`${who} потребує уваги`, text: reason }]
}

export type HomeStats = { many: boolean; sunW: number; inW: number; useW: number; soc: number; kwh: number; capKwh: number }

/** The names the pages show: the given name; two stations nobody has named yet are both the model, so the Bluetooth name. */
export function stationLabels(list: Input[]): string[] {
  return list.map((i) => (list.filter((o) => o.name === i.name).length > 1 ? (i.deviceName ?? i.name) : i.name))
}

/** «до 90 % о 15:20», «повна о 15:20». */
const chargedBy = (r: { minutesToFull: number; fullAt: Date }, limit: number, nowMs: number) => {
  const by = fullBy(r.minutesToFull, r.fullAt, nowMs)
  return limit < 100 ? tr`до ${limit} % ${by}` : tr`повна ${by}`
}

// One station's part of the banner when there are several: each has its own load, so each its own time.
function partOf(i: Input, s: Reading, gridOn: boolean): string {
  const r = runwayOf(s, i.now)
  const limit = i.settings?.chargeLimit ?? 100
  if (s.gridHz > 0) {
    if (r.kind === 'charging') return chargedBy(r, limit, i.now)
    return s.soc >= limit ? tr`заряджена` : tr`не заряджається`
  }
  if (r.kind === 'charging') return tr`від сонця +${s.inTotal} W`
  if (r.kind !== 'discharging') return tr`нічого не віддає`
  const left = r.minutesLeft > TWO_DAYS ? tr`понад 2 доби` : tr`до ${dayClock(r.until, i.now)}`
  return gridOn ? tr`від батареї, ${left}` : left
}

/** The top of the overview for the whole house: one station as before; with several, the power is
 *  on if any station sees the grid, the numbers add up over the stations on line, «Потребує уваги» names each. */
export function homeOverview(list: Input[]) {
  const many = list.length > 1
  const names = stationLabels(list)
  const label = (i: Input) => names[list.indexOf(i)]
  const attention = list.flatMap((i, at) => attentionList(i, many ? names[at] : undefined).map((a) => ({ ...a, at })))
  const live = list.filter((i) => i.status && i.state === 'connected')
  // One station shows its numbers even when old (the banner says they are); several add up only the current ones.
  const shown = (many ? live : list.filter((i) => i.status)).map((i) => ({ i, s: i.status! }))
  const cap = shown.reduce((a, x) => a + x.i.capacityWh, 0)
  const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d
  const stats: HomeStats | null = shown.length
    ? {
        many,
        sunW: shown.reduce((a, x) => a + x.s.dcIn, 0),
        inW: shown.reduce((a, x) => a + x.s.inTotal, 0),
        useW: shown.reduce((a, x) => a + x.s.outTotal, 0),
        soc: round(shown.reduce((a, x) => a + x.s.soc * x.i.capacityWh, 0) / cap, 1),
        kwh: round(shown.reduce((a, x) => a + storedKWh(x.s.soc, x.i.capacityWh), 0), 2),
        capKwh: round(shown.reduce((a, x) => a + storedKWh(100, x.i.capacityWh), 0), 2),
      }
    : null
  // Since when there is light or none: the outage began when the station that has watched longest saw it go; the light is
  // seen by the stations in the socket, and one put in later says less.
  const seeing = live.filter((i) => i.status!.gridHz > 0)
  const starts = (seeing.length ? seeing.map((i) => i.onSince) : live.map((i) => i.offSince)).filter((t) => t != null)
  const since = starts.length ? Math.min(...starts) : null
  if (!many || list[0].state === 'unsupported') return { banner: homeBanner(list[0]), attention, stats, since }
  // Several, none on line: about all of them, each with what was seen last, not the first one alone.
  if (!live.length) {
    const seen = list.map((i) => `${label(i)} — ${i.status && i.lastUpdate !== null ? `${seenAt(i.lastUpdate, i.now)}, ${num(i.status.soc)} %` : tr`даних ще немає`}`)
    return { banner: bannerOf('none', tr`Жодна станція не на зв’язку`, tr`Останні дані: ${seen.join(' · ')}.`), attention, stats, since }
  }

  const now = live[0].now
  const gridOn = seeing.length > 0
  const parts = live.map((i) => `${label(i)} — ${partOf(i, i.status!, gridOn)}`).join(' · ')
  const offline = list.length - live.length
  const tail = offline ? ` ${tr`${offline} ${plural(offline, 'станція|станції|станцій')} не на зв’язку.`}` : ''
  if (gridOn) return { banner: bannerOf('on', tr`Світло є`, `${parts}.${tail}`), attention, stats, since }
  const due = live[0].returnAt ? ` ${backBy(live[0].returnAt, now)}` : ''
  return { banner: bannerOf('off', darkFor(since, now), tr`Заряду вистачить: ${parts}.` + due + tail, tr`дім працює від станцій`), attention, stats, since }
}

export type DeviceCard = {
  name: string
  sub: string
  tone: 'ok' | 'info' | 'warn' | 'err' | 'idle'
  word: string
  value: string
  note: string
  /** The note without the power it charges with, «+850 W, ». */
  rest: string
  href: string
  lock: boolean
  /** Shown in the detailed mode. flow: what comes in and goes out, drawn by the arcs too. */
  details: { k: string; v: string; flow?: true }[]
  tech: string
}

const TONE = { ok: 'ok', charging: 'info', warn: 'warn', offline: 'err', idle: 'idle' } as const
const WORD = { ok: tr`Працює`, info: tr`Заряджається`, warn: tr`Потребує уваги`, err: tr`Немає зв’язку`, idle: tr`Не підключено` } as const

/** The station as a device card of the overview; Home Assistant devices will use the same card. */
export function stationCard(i: Input): DeviceCard {
  const s = i.status
  const h = healthOf(i.state, s, i.settings, i.now, i.lastUpdate, i.returnAt)
  const tone = TONE[h.level]
  // Charging says what kind: «Вирівнює комірки» at 100 %.
  const base = { name: i.name, sub: tr`Портативна станція · ${i.deviceName ?? 'Bluetooth'}`, tone, word: h.level === 'charging' ? h.word : WORD[tone], href: '#station', lock: true, tech: i.deviceName ? `bluetooth: ${i.deviceName}` : '' }
  if (!s) return { ...base, word: i.state === 'connecting' || i.state === 'reconnecting' ? tr`Підключення…` : WORD.idle, value: '—', note: tr`підключіть станцію`, rest: tr`підключіть станцію`, details: [] }
  const details: DeviceCard['details'] = [
    { k: tr`Вхід`, v: `${s.inTotal} W`, flow: true },
    { k: tr`Вихід`, v: `${s.outTotal} W`, flow: true },
    { k: tr`Мережа`, v: s.gridHz > 0 ? tr`є, ${num(s.gridHz)} Hz` : tr`немає¦мережа` },
  ]
  const card = (rest: string, power = ''): DeviceCard => ({ ...base, value: `${num(s.soc)} %`, note: power + rest, rest, details })
  if (i.state !== 'connected') return card(i.lastUpdate === null ? tr`немає зв’язку` : tr`дані ${ago(i)}`)
  const r = runwayOf(s, i.now)
  if (r.kind === 'discharging') {
    const short = i.returnAt !== null && !(s.gridHz > 0) && !vsPowerReturn(r.minutesLeft, s.outTotal, i.now, i.returnAt).reaches
    const until = dayClock(r.until, i.now)
    return card(r.minutesLeft > TWO_DAYS ? tr`вистачить понад 2 доби` : short ? tr`вистачить до ${until} — раніше за світло` : tr`вистачить до ${until}`)
  }
  if (r.kind === 'charging') return card(chargedBy(r, i.settings?.chargeLimit ?? 100, i.now), `+${s.inTotal} W, `)
  return card(s.gridHz > 0 ? tr`живиться від мережі` : tr`не розряджається`)
}

// For the pages: the same inputs from the app-wide station, recounted every half minute so the
// durations ("Світла немає 2 год 14 хв") keep running between station updates.
export function useNow(ms = 30_000) {
  const now = ref(Date.now())
  let t = 0
  onMounted(() => (t = window.setInterval(() => (now.value = Date.now()), ms)))
  onUnmounted(() => clearInterval(t))
  return now
}

const inputOf = (st: Station, now: number): Input => ({
  // Live from the cloud reads as connected: the numbers are the station now, only another device holds its Bluetooth.
  status: st.status.value, settings: st.settings.value, state: st.live.value ? 'connected' : st.state.value, now, lastUpdate: st.lastUpdate.value,
  offSince: gridSince(st.history.value, now).off, onSince: litSince(st.history.value, useSchedule().days.value, now), returnAt: returnMoment(now), deviceName: st.deviceName.value, blank: st.id.value === null,
  name: stationName(st.deviceName.value, st.driver.model), capacityWh: st.driver.capacityWh,
})

/** Every station with its input, for the overview and the wall screen; with none in the list yet, the new one. */
export function useStationInputs() {
  const { list, current } = useStations()
  const now = useNow()
  return computed(() => (list.value.length ? list.value : [current.value]).map((st) => ({ st, input: inputOf(st, now.value) })))
}

/** What the scenario conditions are checked against, for the scenario pages. */
export function useScenarioCtx() {
  const st = useStation()
  const now = useNow()
  return computed(() => ctxOf(st, now.value))
}
