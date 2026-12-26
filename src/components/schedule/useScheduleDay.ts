// The day a card of the schedule shows, and what it says about it: the forecast, today as the stations saw it, what
// charging now gives, and the words for what is not known. For the site's own card and for the one with a choice of shows.
import { computed, ref, watch } from 'vue'
import { actualDay } from '../../devices/core/actual'
import { chargePlan, type ChargePlan } from '../../devices/core/hourly'
import { clock } from '../../devices/core/runway'
import { promisedReturn } from '../../devices/core/powerReturn'
import { when } from '../../devices/core/scenarios'
import { lightAt, plannedAt, useSchedule } from '../../devices/core/schedule'
import type { Station } from '../../devices/core/station'
import { chargeWhy, scheduleProblem, seenNote } from '../scheduleCompact'
import { useHouseForecast } from '../useHouseForecast'
import { calmDay, dueSince } from './calm/calm'
import { tr } from '../../i18n/tr'

const STALE = 2 * 3_600_000 // a schedule not read again for so long promises no calm

export function useScheduleDay(stations: () => Station[]) {
  const { queue, days, fetched, state } = useSchedule()
  const { now, batteries, f, limit } = useHouseForecast(stations)
  const many = computed(() => stations().length > 1)
  /** With every station switched off the charge is the one last seen: when that was, another day in full. */
  const seen = computed(() => {
    const t = f.value.seenAt
    return t === null ? null : tr`востаннє ${new Date(t).toDateString() === new Date(now.value).toDateString() ? clock(new Date(t)) : when(t, now.value)}`
  })

  /** While there is power and an outage ahead: what each grid charge power gives by it, station by station. */
  const plans = computed(() => {
    const by = f.value.chargeBy
    return by === null ? [] : stations().map((st) => chargePlan(st, now.value, by, many.value)).filter((p): p is ChargePlan => p !== null)
  })
  const dark = computed(() => !!f.value.days[0]?.outages.some((o) => o.from <= now.value && now.value < o.to))
  /** The light now is not as the schedule has it: the outage of the hours now is the stations', or there is none. */
  const offPlan = computed(() => lightAt(days.value, now.value) === dark.value)
  /** An outage of which the schedule does not say till when, or the user has said it over the schedule. */
  const asks = computed(() => dark.value && (plannedAt(days.value, now.value) === false || promisedReturn(now.value) !== null))
  const dayIdx = ref(0)
  // At midnight «Завтра» becomes today: back to the first tab, or the page would show the day after.
  watch(() => f.value.days[0]?.start, () => (dayIdx.value = 0))
  const view = computed(() => f.value.days[dayIdx.value] ?? f.value.days[0])
  const fact = computed(() => {
    const today = f.value.days[0]
    return today ? actualDay(stations().map((st) => st.history.value), today.start, now.value, (t) => lightAt(days.value, t)) : null
  })
  const factToday = computed(() => (view.value === f.value.days[0] ? fact.value : null))

  /** The light stays till the end of today; null when it does not or cannot be promised. */
  const quiet = computed(() =>
    state.value === 'emergency' || (state.value === 'error' && now.value - (fetched.value ?? 0) > STALE) ? null
      : calmDay(f.value, now.value, { offPlan: offPlan.value, wasOff: !!fact.value?.segments.some((g) => g.kind === 'off') }),
  )
  /** Out of light when the schedule has just given it back; '' otherwise. */
  const due = computed(() => {
    const t = dark.value && offPlan.value ? dueSince(days.value, now.value) : null
    if (t === null) return ''
    const at = clock(new Date(t))
    return many.value ? tr`За графіком світло є з ${at}, станції його не бачать.` : tr`За графіком світло є з ${at}, станція його не бачить.`
  })

  const problem = computed(() => scheduleProblem(state.value, queue.value, !!fetched.value, f.value.days.length > 0))
  const why = computed(() => chargeWhy(f.value.charge, stations().some((st) => st.deviceName.value), many.value, !!view.value?.unknown))
  const footnote = computed(() => {
    if (f.value.charge !== 'ok') return tr`Заряд до зараз — як його записав сайт («—»: даних від станції тоді не було).`
    // On line: the appliances and the station as now. Switched off: its last seen charge, kept.
    const live = batteries.value.filter((b) => b.seenAt === undefined)
    const load = live.reduce((a, b) => a + b.loadW, 0)
    const own = live.reduce((a, b) => a + b.ownW!, 0)
    const m = batteries.value.length > 1
    const from = [
      ...(live.length > 1 ? [tr`якщо прилади братимуть стільки ж, як зараз (~${load} W), а станції самі ~${own} W`]
        : live.length ? [tr`якщо прилади братимуть стільки ж, як зараз (~${load} W), а станція сама ~${own} W`]
        : []),
      ...batteries.value
        .filter((b) => b.seenAt !== undefined)
        .map((b) => {
          const [soc, at] = [Math.round(b.soc), when(b.seenAt!, now.value)]
          return m ? tr`${b.name} — ${soc} %, як сайт бачив її ${at}: вимкнена станція не розряджається` : tr`${soc} %, як сайт бачив станцію ${at}: вимкнена станція не розряджається`
        }),
    ]
    // Charged by the grid only in the socket: said, since a station out of it stays where it is when the power is back.
    const out = batteries.value.filter((b) => b.plugged !== true)
    const names = out.map((b) => b.name).join(', ')
    const plug =
      !out.length ? m ? tr`Коли світло є, станції заряджаються від мережі.` : tr`Коли світло є, станція заряджається від мережі.`
      : out.length > 1 ? tr`Зарядку від мережі не рахую для: ${names} — коли світло було, вони були не в розетці.`
      : m ? tr`Зарядку від мережі не рахую для: ${names} — коли світло було, вона була не в розетці.`
      : out[0].plugged === false ? tr`Зарядку від мережі не рахую: коли світло було, станція була не в розетці.`
      : tr`Зарядку від мережі не рахую: сайт ще не бачив станцію в розетці.`
    return [
      tr`Заряд до зараз — як його записав сайт («—»: даних від станції тоді не було), далі — прогноз: ${from.join('; ')}.`,
      plug,
      tr`Сайт перераховує його щохвилини.`,
    ].join(' ')
  })
  /** The aggregator gets tomorrow only once DTEK publishes it, and the card says why there is no «Завтра». */
  const noTomorrow = computed(() => lightAt(days.value, new Date(now.value).setHours(24, 0, 0, 0)) === null)
  // Emergency outages switch the schedule off: with today's hours shown, those the file declares are tomorrow's.
  const emergency = computed(() => (noTomorrow.value && state.value === 'emergency' ? tr`На завтра оголошено екстрені відключення — світло можуть вимкнути будь-коли.` : null))
  /** Why there is no charge ahead, or when an old one was seen; '' when it is the charge now. */
  const note = computed(() => why.value || seenNote(batteries.value, now.value))
  /** What to write at now on a picture of the day. */
  const nowTag = computed(() => {
    const soc = f.value.socNow === null ? '' : `${f.value.socNow} %`
    return seen.value ? `${seen.value} · ${soc.replace(' ', '\u00a0')}` : soc ? tr`зараз ${soc}` : tr`зараз`
  })
  return { queue, fetched, state, now, batteries, f, limit, seen, plans, offPlan, asks, dayIdx, view, fact, factToday, problem, why, note, nowTag, footnote, noTomorrow, emergency, quiet, due }
}
