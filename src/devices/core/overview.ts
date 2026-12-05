import { computed, onMounted, onUnmounted, ref } from 'vue'
import { SHORT_OF_RETURN, attentionOf, healthOf } from './health'
import { stationName } from './name'
import { returnMoment } from './powerReturn'
import type { Reading, StationSettings } from './types'
import { clock, dayClock, formatDuration, runwayOf, vsPowerReturn } from './runway'
import { ctxOf, gridSince } from './scenarios'
import type { ConnState, Station } from './station'
import { useStation, useStations } from './stations'

// What the home overview ("Огляд дому") says, worked out from the one station there is.

export interface Input {
  status: Reading | null
  settings: StationSettings | null
  state: ConnState
  now: number
  lastUpdate: number | null
  /** Start of the current outage from the minute history; null when unknown. */
  offSince: number | null
  /** When the power is due back by the schedule the user typed in. */
  returnAt: Date | null
  deviceName?: string | null
  /** The name the user gave the station; the model until then. */
  name: string
}

const MIN = 60_000
const TWO_DAYS = 48 * 60
const pct = (v: number) => String(v).replace('.', ',')
const ago = (i: Input) => {
  const min = i.lastUpdate === null ? null : Math.floor((i.now - i.lastUpdate) / MIN)
  return min === null ? null : min < 1 ? 'щойно' : `${formatDuration(min)} тому`
}

// Past two days a bare time would be of some later day: as headline() does.
const fullBy = (min: number, at: Date, nowMs: number) => (min > TWO_DAYS ? 'за понад 2 доби' : `о ${dayClock(at, nowMs)}`)

/** The banner at the top: is there power, and for how long the house is covered. */
export function homeBanner(i: Input): { tone: 'off' | 'on' | 'none'; title: string; text: string } {
  const s = i.status
  if (!s) {
    if (i.state === 'unsupported')
      return { tone: 'none', title: 'Цей браузер не підтримує Bluetooth', text: 'Відкрийте сайт у Chrome або Edge (комп’ютер, Android) чи в Bluefy (iPhone).' }
    return {
      tone: 'none',
      title: i.state === 'connecting' || i.state === 'reconnecting' ? 'Підключення до станції…' : 'Станцію не підключено',
      text: 'Підключіть станцію — тут буде видно, чи є світло і на скільки вистачить заряду.',
    }
  }
  if (i.state !== 'connected')
    return { tone: 'none', title: i.state === 'idle' ? 'Станцію не підключено' : 'Немає зв’язку зі станцією', text: i.lastUpdate === null ? 'Даних ще немає.' : `Останні дані о ${clock(new Date(i.lastUpdate))}: заряд ${pct(s.soc)} %.` }
  const r = runwayOf(s, i.now)
  if (s.gridHz === 0) {
    const dur = i.offSince === null ? '' : ` ${formatDuration(Math.floor((i.now - i.offSince) / MIN))}`
    let text =
      r.kind === 'discharging'
        ? r.minutesLeft > TWO_DAYS ? 'Заряду вистачить понад 2 доби.' : `Заряду вистачить приблизно на ${formatDuration(r.minutesLeft)} — до ${dayClock(r.until, i.now)}.`
        : r.kind === 'charging' ? `Станція заряджається від сонця: ${s.inTotal} W.` : 'Станція нічого не віддає.'
    if (i.returnAt) text += ` За графіком світло повернеться ~${dayClock(i.returnAt, i.now)}.`
    return { tone: 'off', title: `Світла немає${dur} — дім працює від станції`, text }
  }
  const limit = i.settings?.chargeLimit ?? 100
  if (r.kind === 'charging')
    return { tone: 'on', title: 'Світло є — станція заряджається', text: `${limit < 100 ? `Дійде до ${limit} %` : 'Буде повною'} ${fullBy(r.minutesToFull, r.fullAt, i.now)}.` }
  if (s.soc >= limit) return { tone: 'on', title: 'Світло є — станція заряджена', text: 'Прилади живляться від мережі.' }
  return { tone: 'on', title: 'Світло є', text: 'Прилади живляться від мережі, станція не заряджається.' }
}

export type Attention = { tone: 'warn' | 'err'; title: string; text: string }

/** "Потребує уваги": what to look at now. */
export function attentionList(i: Input): Attention[] {
  const s = i.status
  if (!s) return []
  // Old numbers are not judged as if current: only the lost link is said.
  if (i.state === 'reconnecting' || (i.state === 'connecting' && i.lastUpdate !== null))
    return [{ tone: 'err', title: 'Станція не на зв’язку', text: `Дані ${ago(i)}. Сайт перепідключається сам.` }]
  if (i.state !== 'connected') return [] // disconnected on purpose
  const reason = attentionOf(s, i.settings, i.now, i.returnAt)
  if (!reason) return []
  const r = runwayOf(s, i.now)
  if (reason.startsWith(SHORT_OF_RETURN) && r.kind === 'discharging' && i.returnAt) {
    const vs = vsPowerReturn(r.minutesLeft, s.outTotal, i.now, i.returnAt)
    const fix = vs.maxLoadW < 10 ? 'Дотягнути не вийде навіть без навантаження.' : `Щоб дотягнути, навантаження має бути до ${vs.maxLoadW} W (зараз ${s.outTotal} W).`
    return [{ tone: 'warn', title: 'Станція сяде раніше, ніж дадуть світло', text: `Вистачить до ${dayClock(r.until, i.now)}, світло ~${dayClock(i.returnAt, i.now)}. ${fix}` }]
  }
  return [{ tone: 'warn', title: 'Станція потребує уваги', text: reason }]
}

export type DeviceCard = {
  name: string
  sub: string
  tone: 'ok' | 'info' | 'warn' | 'err' | 'idle'
  word: string
  value: string
  note: string
  href: string
  lock: boolean
  /** Shown in the detailed mode. */
  details: { k: string; v: string }[]
  tech: string
}

const TONE = { ok: 'ok', charging: 'info', warn: 'warn', offline: 'err', idle: 'idle' } as const
const WORD = { ok: 'Працює', info: 'Заряджається', warn: 'Потребує уваги', err: 'Немає зв’язку', idle: 'Не підключено' } as const

/** The station as a device card of the overview; Home Assistant devices will use the same card. */
export function stationCard(i: Input): DeviceCard {
  const s = i.status
  const tone = TONE[healthOf(i.state, s, i.settings, i.now, i.lastUpdate, i.returnAt).level]
  const base = { name: i.name, sub: `Портативна станція · ${i.deviceName ?? 'Bluetooth'}`, tone, word: WORD[tone], href: '#station', lock: true, tech: i.deviceName ? `bluetooth: ${i.deviceName}` : '' }
  if (!s) return { ...base, word: i.state === 'connecting' || i.state === 'reconnecting' ? 'Підключення…' : WORD.idle, value: '—', note: 'підключіть станцію', details: [] }
  const details = [
    { k: 'Вхід', v: `${s.inTotal} W` },
    { k: 'Вихід', v: `${s.outTotal} W` },
    { k: 'Мережа', v: s.gridHz > 0 ? `є, ${pct(s.gridHz)} Hz` : 'немає' },
  ]
  if (i.state !== 'connected') return { ...base, value: `${pct(s.soc)} %`, note: i.lastUpdate === null ? 'немає зв’язку' : `дані ${ago(i)}`, details }
  const r = runwayOf(s, i.now)
  let note: string
  if (r.kind === 'discharging') {
    const short = i.returnAt !== null && !(s.gridHz > 0) && !vsPowerReturn(r.minutesLeft, s.outTotal, i.now, i.returnAt).reaches
    note = r.minutesLeft > TWO_DAYS ? 'вистачить понад 2 доби' : `вистачить до ${dayClock(r.until, i.now)}${short ? ' — раніше за світло' : ''}`
  } else if (r.kind === 'charging') {
    const limit = i.settings?.chargeLimit ?? 100
    note = `+${s.inTotal} W, ${limit < 100 ? `до ${limit} %` : 'повна'} ${fullBy(r.minutesToFull, r.fullAt, i.now)}`
  } else note = s.gridHz > 0 ? 'живиться від мережі' : 'не розряджається'
  return { ...base, value: `${pct(s.soc)} %`, note, details }
}

// For the pages: the same inputs from the app-wide station, recounted every half minute so the
// durations ("Світла немає 2 год 14 хв") keep running between station updates.
function useNow(ms = 30_000) {
  const now = ref(Date.now())
  let t = 0
  onMounted(() => (t = window.setInterval(() => (now.value = Date.now()), ms)))
  onUnmounted(() => clearInterval(t))
  return now
}

const inputOf = (st: Station, now: number): Input => ({
  status: st.status.value, settings: st.settings.value, state: st.state.value, now, lastUpdate: st.lastUpdate.value,
  offSince: gridSince(st.history.value, now).off, returnAt: returnMoment(now), deviceName: st.deviceName.value,
  name: stationName(st.deviceName.value, st.driver.model),
})

export function useOverviewInput() {
  const st = useStation()
  const now = useNow()
  return computed(() => inputOf(st, now.value))
}

/** Every station with its card's input, for "Пристрої"; with none in the list yet, the new one. */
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
