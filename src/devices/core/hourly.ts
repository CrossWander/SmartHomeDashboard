import { outages } from './history'
import { stationName } from './name'
import { ownNow } from './ownDraw'
import { clock, dayClock, formatDuration } from './runway'
import { lightAt, nextChanges, type ScheduleDays } from './schedule'
import type { Station } from './station'

// «Світло і заряд по годинах»: the DTEK schedule hour by hour, with what the stations' charge will be then. A forecast,
// not a record: from the charge, the load and the grid charge now, counted again whenever they change.

const MIN = 60_000
const HALF = 30 * MIN
// dayClock's day goes before the word: «о 14:00», «завтра о 01:00»; «близько 16:05», «завтра близько 02:10».
const said = (word: string, t: number, nowMs: number) => dayClock(new Date(t), nowMs).replace(/^(\D*)/, `$1${word} `)

/** One station as the forecast needs it. */
export type Battery = {
  name: string
  capacityWh: number
  soc: number
  chargeLimit: number
  dischargeLimit: number
  /** % a minute it gains while there is power. */
  chargeRate: number
  /** W from the battery while there is none: the appliances as now, and the station itself (null: not known yet). */
  loadW: number
  ownW: number | null
}

export type HourColumn = { t: number; label: string; light: boolean; soc: number | null; note: string }
export type Forecast = {
  columns: HourColumn[]
  /** The outages over their columns, [from, to). */
  groups: { from: number; to: number; title: string }[]
  lead: string
  verdict: { ok: boolean; head: string; text: string } | null
  /** offline: no station on line; unknown: what one spends itself is not known yet. */
  charge: 'ok' | 'offline' | 'unknown'
}

/** A station on line as a Battery; null when there is no current reading. */
export function batteryOf(st: Station, nowMs: number): Battery | null {
  const s = st.status.value
  if (!s || st.state.value !== 'connected') return null
  const set = st.settings.value
  const cap = st.driver.capacityWh
  const limit = set?.chargeLimit ?? 100
  const charging = s.gridHz > 0 && s.minutesToFull > 0 && s.soc < limit
  return {
    name: stationName(st.deviceName.value, st.driver.model),
    capacityWh: cap,
    soc: s.soc,
    chargeLimit: limit,
    dischargeLimit: set?.dischargeLimit ?? 10,
    // ponytail: linear at the station's pace, or the set grid power when not charging now; no taper near full.
    chargeRate: charging ? (limit - s.soc) / s.minutesToFull : (((set?.acChargeW ?? 0) / cap) * 100) / 60,
    loadW: s.outTotal,
    ownW: ownNow(s, cap, st.driver.id, st.driver.acOn?.(s), outages(st.history.value, nowMs, cap)),
  }
}

/**
 * Everything the card shows. lightNow: whether the stations on line see the grid (null: none on line); it holds until
 * the schedule next changes, so an outage off the schedule lasts at least that long. max: columns at most.
 */
export function houseForecast(days: ScheduleDays, nowMs: number, lightNow: boolean | null, batteries: Battery[], max = 15): Forecast {
  const change = nextChanges(days, nowMs, 1)[0]?.at.getTime() ?? Infinity
  const light = (t: number) => {
    const s = lightAt(days, t)
    return s === null ? null : lightNow !== null && t < change ? lightNow : s
  }
  const next = (t: number) => Math.floor(t / HALF) * HALF + HALF
  // When the power comes back after t; null past the published days.
  const backAt = (t: number) => {
    for (let b = next(t); ; b += HALF) {
      const l = light(b)
      if (l !== false) return l === null ? null : b
    }
  }

  const cols: { t: number; light: boolean }[] = []
  const l0 = light(nowMs)
  if (l0 !== null) cols.push({ t: nowMs, light: l0 })
  for (let t = next(nowMs); l0 !== null && cols.length < max; t += HALF) {
    const l = light(t)
    if (l === null) break
    if (new Date(t).getMinutes() === 0 || l !== light(t - HALF)) cols.push({ t, light: l })
  }

  // The outage the lead and the verdict are about: the one now, else the next.
  let target: { start: number; end: number | null; now: boolean } | null = null
  if (l0 === false) target = { start: nowMs, end: backAt(nowMs), now: true }
  else
    for (let t = next(nowMs), l = light(t); l !== null; t += HALF, l = light(t))
      if (!l) {
        target = { start: t, end: backAt(t), now: false }
        break
      }
  const from = target ? said('о', target.start, nowMs) : ''
  const lead = !target
    ? cols.length ? 'Відключень за графіком найближчим часом немає.' : ''
    : target.now
      ? target.end ? `Зараз світла немає — за графіком повернеться ${said('о', target.end, nowMs)}.` : 'Зараз світла немає.'
      : `${from[0].toUpperCase()}${from.slice(1)} світло зникне${target.end ? ` на ${formatDuration((target.end - target.start) / MIN)}` : ''}.`

  const groups: Forecast['groups'] = []
  for (let i = 0; i < cols.length; i++) {
    if (cols[i].light) continue
    let j = i
    while (j < cols.length && !cols[j].light) j++
    const end = cols[j]?.t ?? backAt(cols[j - 1].t)
    const to = end === null ? '' : clock(new Date(end))
    const title = i === 0 ? `Без світла${to && ` до ${to}`}` : `Без світла ${to ? `${clock(new Date(cols[i].t))}–${to}` : `з ${clock(new Date(cols[i].t))}`}`
    groups.push({ from: i, to: j, title })
    i = j
  }

  const charge: Forecast['charge'] = !batteries.length ? 'offline' : batteries.some((b) => b.ownW === null) ? 'unknown' : 'ok'
  const columns: HourColumn[] = cols.map((c, i) => ({ ...c, label: i ? clock(new Date(c.t)) : 'Зараз', soc: null, note: '' }))
  if (charge !== 'ok') return { columns, groups, lead, verdict: null, charge }

  // Minute by minute, each station on its own (one may run out while another lasts).
  const until = Math.max(cols.at(-1)?.t ?? nowMs, target?.end ?? 0)
  const steps = Math.ceil((until - nowMs) / MIN)
  const sims = batteries.map((b) => {
    const drop = (((b.loadW + b.ownW!) / b.capacityWh) * 100) / 60
    const soc = [b.soc]
    const empty: number[] = []
    let s = b.soc
    let dry = false
    for (let i = 0; i < steps; i++) {
      const t = nowMs + i * MIN
      if (light(t) !== false) {
        s = Math.max(s, Math.min(b.chargeLimit, s + b.chargeRate))
        dry = false
      } else if ((s -= drop) <= b.dischargeLimit) {
        if (!dry) empty.push(t + MIN) // the sockets go off here
        s = b.dischargeLimit
        dry = true
      }
      soc.push(s)
    }
    return { b, soc, empty }
  })
  const idx = (t: number) => Math.min(steps, Math.round((t - nowMs) / MIN))
  const cap = batteries.reduce((a, b) => a + b.capacityWh, 0)
  const house = (t: number) => Math.round(sims.reduce((a, x) => a + x.soc[idx(t)] * x.b.capacityWh, 0) / cap)
  for (const c of columns) c.soc = house(c.t)
  for (const x of sims)
    for (const e of x.empty) {
      const c = columns.find((c) => c.t >= e)
      if (c && !c.note) c.note = `сяде ${clock(new Date(e))}`
    }

  let verdict: Forecast['verdict'] = null
  if (target?.end) {
    const { start, end } = target
    const many = batteries.length > 1
    const bad = sims.map((x) => ({ ...x, e: x.empty.find((e) => e > start && e < end) })).find((x) => x.e !== undefined)
    if (!bad) {
      const where = many ? 'у станціях' : 'у станції'
      const back = said('о', end, nowMs)
      verdict = {
        ok: true,
        head: 'Заряду вистачить:',
        text: target.now
          ? `коли світло повернеться ${back}, ${where} буде близько ${house(end)} %.`
          : `${said('о', start, nowMs)} ${where} буде близько ${house(start)} %, а коли світло повернеться ${back} — близько ${house(end)} %.`,
      }
    } else {
      const b = bad.b
      const usableWh = ((bad.soc[idx(start)] - b.dischargeLimit) / 100) * b.capacityWh
      const maxLoadW = Math.floor(((usableWh * 60) / ((end - start) / MIN) - b.ownW!) / 10) * 10
      const fix = maxLoadW >= 10 ? `Щоб вистачило, тримайте навантаження${many ? ` на ${b.name}` : ''} до ${maxLoadW} W.` : 'Навіть без навантаження не вистачить.'
      verdict = {
        ok: false,
        head: 'Заряду не вистачить:',
        text: `${said('близько', bad.e!, nowMs)} ${many ? b.name : 'станція'} розрядиться до ${b.dischargeLimit} % і вимкне розетки — за ${formatDuration((end - bad.e!) / MIN)} до світла. ${fix}`,
      }
    }
  }
  return { columns, groups, lead, verdict, charge }
}
