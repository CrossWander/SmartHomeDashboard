import { outages, type Point } from './history'
import { stationName } from './name'
import { ownNow } from './ownDraw'
import { clock, dayClock, formatDuration } from './runway'
import { when } from './scenarios'
import { lightAt, nextChanges, type ScheduleDays } from './schedule'
import type { Station } from './station'

// «Світло і заряд по годинах»: each published day of the DTEK schedule whole, hour by hour, with the stations' charge:
// as the site recorded it until now, then a forecast from the charge, the load and the grid charge now.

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
  /** In the grid's socket, so it charges while there is power; null: the site has not seen it with power yet. */
  plugged: boolean | null
  /** Switched off: when the site last saw it; its charge is from then and stays, loadW and ownW 0. */
  seenAt?: number
}

/** An hour from t: the light at its start, the charge then (recorded or forecast); empty: a station at its discharge limit. */
export type Hour = { t: number; light: boolean; soc: number | null; empty: boolean }
/** One day: its 24 hours and its outages, [from, to) cut at midnight; the titles say the real times. */
export type DayView = { label: string; start: number; hours: Hour[]; outages: { from: number; to: number; title: string }[] }
/** A step of the folded card: the light on or off, a station running out, or what the schedule does not say yet. */
export type Step = { icon: 'on' | 'off' | 'empty' | 'later'; when: string; text: string; warn: boolean }
export type Forecast = {
  days: DayView[]
  lead: string
  verdict: { ok: boolean; head: string; text: string } | null
  /** offline: no station on line; unknown: what one spends itself is not known yet. */
  charge: 'ok' | 'offline' | 'unknown'
  /** The house's charge now; null with no station on line. */
  socNow: number | null
  /** Every station switched off: when the site last saw them (the earliest), socNow is from then; null otherwise. */
  seenAt: number | null
  /** Folded: now, then the next two things that happen. */
  chain: Step[]
  /** When the next outage starts while there is power now, to charge by; null in an outage or with none ahead. */
  chargeBy: number | null
}

/**
 * Whether the station was in the socket the last time the schedule had power and the site recorded it: the grid seen
 * then, or not (the user pulls the charger out when not charging). null: no such minute.
 */
function pluggedBefore(points: Point[], days: ScheduleDays): boolean | null {
  for (let i = points.length - 1; i >= 0; i--) {
    const p = points[i]
    if (p.grid) return true
    if (p.grid === false && lightAt(days, p.t) === true) return false
  }
  return null
}

/**
 * A station not on line — the user switches it off between outages: its charge as the site last saw it, kept, since a
 * station switched off does not drain (2026-12-09, the user's choice: wrong for one only out of reach); null when never seen.
 */
function lastSeen(st: Station, days: ScheduleDays): Battery | null {
  const h = st.history.value
  const cap = st.driver.capacityWh
  const last = h.at(-1)
  if (!last) return null
  const set = st.settings.value
  const plugged = pluggedBefore(h, days)
  return {
    name: stationName(st.deviceName.value, st.driver.model),
    capacityWh: cap,
    soc: last.soc,
    chargeLimit: set?.chargeLimit ?? 100,
    dischargeLimit: set?.dischargeLimit ?? 10,
    chargeRate: plugged ? (((set?.acChargeW ?? 0) / cap) * 100) / 60 : 0,
    loadW: 0,
    ownW: 0,
    plugged,
    seenAt: last.t,
  }
}

/** A station as a Battery: on line from its reading now; switched off from what the site last saw. */
export function batteryOf(st: Station, nowMs: number, days: ScheduleDays): Battery | null {
  const s = st.status.value
  if (!s || st.state.value !== 'connected') return lastSeen(st, days)
  const set = st.settings.value
  const cap = st.driver.capacityWh
  const limit = set?.chargeLimit ?? 100
  const charging = s.gridHz > 0 && s.minutesToFull > 0 && s.soc < limit
  const plugged = s.gridHz > 0 || s.acIn > 0 ? true : pluggedBefore(st.history.value, days)
  return {
    name: stationName(st.deviceName.value, st.driver.model),
    capacityWh: cap,
    soc: s.soc,
    chargeLimit: limit,
    dischargeLimit: set?.dischargeLimit ?? 10,
    // ponytail: linear at the station's pace, or the set grid power when not charging now; no taper near full. Out of
    // the socket it does not charge when the power comes back.
    chargeRate: charging ? (limit - s.soc) / s.minutesToFull : plugged ? (((set?.acChargeW ?? 0) / cap) * 100) / 60 : 0,
    loadW: s.outTotal,
    ownW: ownNow(s, cap, st.driver.id, st.driver.acOn?.(s), outages(st.history.value, nowMs, cap)),
    plugged,
  }
}

/**
 * Everything the card shows: today and tomorrow when published. lightNow: whether the stations on line see the grid (null:
 * none on line); from the half hour now it holds until the schedule next changes, so an outage off the schedule lasts at
 * least that long. recorded: the house's charge at a past moment as the site recorded it, null when it was closed.
 */
export function houseForecast(
  days: ScheduleDays,
  nowMs: number,
  lightNow: boolean | null,
  batteries: Battery[],
  recorded: (t: number) => number | null = () => null,
): Forecast {
  const change = nextChanges(days, nowMs, 1)[0]?.at.getTime() ?? Infinity
  const half = Math.floor(nowMs / HALF) * HALF
  const offSchedule = lightNow === false && lightAt(days, nowMs) === true
  const light = (t: number) => {
    const s = lightAt(days, t)
    return s === null ? null : lightNow !== null && t >= half && t < change ? lightNow : s
  }
  const next = (t: number) => Math.floor(t / HALF) * HALF + HALF
  // When the power comes back after t; null past the published days.
  const backAt = (t: number) => {
    for (let b = next(t); ; b += HALF) {
      const l = light(b)
      if (l !== false) return l === null ? null : b
    }
  }

  const now = new Date(nowMs)
  const views: DayView[] = []
  let viewsEnd = nowMs
  for (let d = 0; d < 2; d++) {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() + d).getTime()
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + d + 1).getTime()
    if (lightAt(days, start) === null) break
    const outages: DayView['outages'] = []
    for (let b = start; b < end; b += HALF) {
      if (light(b) !== false) continue
      let to = b
      while (to < end && light(to) === false) to += HALF
      const back = to < end ? to : backAt(to - HALF)
      const till = back === null ? '' : clock(new Date(back))
      // Begun the day before, or off the schedule now: when it went is not known here.
      const since = (b === start && light(b - HALF) === false) || (offSchedule && b <= nowMs && nowMs < to)
      const title = since ? `Без світла${till && ` до ${till}`}` : `Без світла ${till ? `${clock(new Date(b))}–${till}` : `з ${clock(new Date(b))}`}`
      outages.push({ from: b, to, title })
      b = to
    }
    const hours = Array.from({ length: 24 }, (_, h) => {
      const t = new Date(now.getFullYear(), now.getMonth(), now.getDate() + d, h).getTime()
      return { t, light: light(t) !== false, soc: t <= nowMs ? recorded(t) : null, empty: false }
    })
    views.push({ label: d ? 'Завтра' : 'Сьогодні', start, hours, outages })
    viewsEnd = end
  }

  // The outage the lead and the verdict are about: the one now, else the next.
  const l0 = light(nowMs)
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
    ? views.length ? 'Відключень за графіком найближчим часом немає.' : ''
    : target.now
      ? target.end ? `Зараз світла немає — за графіком повернеться ${said('о', target.end, nowMs)}.` : 'Зараз світла немає.'
      : `${from[0].toUpperCase()}${from.slice(1)} світло зникне${target.end ? ` на ${formatDuration((target.end - target.start) / MIN)}` : ''}.`

  const many = batteries.length > 1
  const cap = batteries.reduce((a, b) => a + b.capacityWh, 0)
  const socNow = cap ? Math.round(batteries.reduce((a, b) => a + b.soc * b.capacityWh, 0) / cap) : null
  const seenAt = batteries.length && batteries.every((b) => b.seenAt !== undefined) ? Math.min(...batteries.map((b) => b.seenAt!)) : null
  // Folded: now (since when, by the schedule), then the next changes of the light and stations running out, by time.
  const chainOf = (houseAt: ((t: number) => number) | null, runOut: { b: Battery; empty: number[] }[]): Step[] => {
    const pc = (s: number | null, approx = true) => (s === null ? '' : ` · ${approx ? '≈' : ''}${s} %`)
    // Switched off, the charge now is the one last seen: «62 % о 11:40», another day «62 % вчора о 11:40».
    const seen = seenAt === null ? '' : new Date(seenAt).toDateString() === new Date(nowMs).toDateString() ? ` о ${clock(new Date(seenAt))}` : ` ${when(seenAt, nowMs)}`
    const pcNow = socNow === null ? '' : `${pc(socNow, false)}${seen}`
    const sched = lightNow === null ? 'за графіком ' : ''
    let since: number | null = null
    if (l0 === false && !offSchedule) {
      let b = half
      while (light(b - HALF) === false) b -= HALF
      if (light(b - HALF) !== null) since = b
    }
    const chain: Step[] = [
      l0 === false
        ? { icon: 'off', when: since === null ? 'зараз' : `зараз · з ${clock(new Date(since))}`, text: `${sched}без світла${pcNow}`, warn: false }
        : { icon: 'on', when: 'зараз', text: `${sched}світло є${pcNow}`, warn: false },
    ]
    const events: { t: number; step: Step }[] = []
    let last = l0
    for (let t = next(nowMs), l = light(t); l !== null; t += HALF, l = light(t)) {
      if (l === last) continue
      last = l
      const back = l ? null : backAt(t)
      const text = l ? 'світло повернеться' : `світло зникне${back ? ` на ${formatDuration((back - t) / MIN)}` : ''}`
      events.push({ t, step: { icon: l ? 'on' : 'off', when: said('о', t, nowMs), text: text + pc(houseAt ? houseAt(t) : null), warn: false } })
    }
    for (const x of runOut)
      for (const e of x.empty)
        events.push({ t: e, step: { icon: 'empty', when: said('близько', e, nowMs), text: `${many ? x.b.name : 'станція'} сяде до ${x.b.dischargeLimit} %`, warn: true } })
    chain.push(...events.sort((a, b) => a.t - b.t).slice(0, 2).map((e) => e.step))
    // Nothing more known: the schedule is not out yet, or it holds no more outages.
    if (chain.length < 3)
      chain.push(
        views.length < 2 || !last
          ? { icon: 'later', when: views.length < 2 ? 'завтра' : 'післязавтра', text: 'графік ще не вийшов', warn: false }
          : { icon: 'later', when: 'до кінця завтра', text: events.length ? 'більше без відключень' : 'без відключень', warn: false },
      )
    return chain
  }

  const chargeBy = target && !target.now ? target.start : null
  const charge: Forecast['charge'] = !batteries.length ? 'offline' : batteries.some((b) => b.ownW === null) ? 'unknown' : 'ok'
  if (charge !== 'ok') return { days: views, lead, verdict: null, charge, socNow, seenAt, chain: chainOf(null, []), chargeBy }

  // Minute by minute, each station on its own (one may run out while another lasts).
  const until = Math.max(viewsEnd, target?.end ?? 0)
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
  const house = (t: number) => Math.round(sims.reduce((a, x) => a + x.soc[idx(t)] * x.b.capacityWh, 0) / cap)
  for (const h of views.flatMap((v) => v.hours))
    if (h.t > nowMs) {
      h.soc = house(h.t)
      h.empty = sims.some((x) => x.soc[idx(h.t)] <= x.b.dischargeLimit)
    }

  let verdict: Forecast['verdict'] = null
  // Every station switched off feeds nothing: «вистачить» would say nothing; with one on line, for it.
  if (target?.end && seenAt === null) {
    const { start, end } = target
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
  return { days: views, lead, verdict, charge, socNow, seenAt, chain: chainOf(house, sims), chargeBy }
}

/** «Якщо поставити на зарядку зараз»: what each grid charge power of a station gives by the next outage. */
/** charging: the station charges already — what it takes and when it is full, said instead of the row. */
export type ChargePlan = { who: string; by: string; steps: { w: string; soc: string; set: boolean; full: boolean }[]; note: string; charging?: string }

/**
 * A station's plan to charge by `until`: from its charge now, or as the site last saw it when it is off (the user
 * switches it off between outages). null: its powers or its charge not known, or nothing to charge.
 */
export function chargePlan(st: Station, nowMs: number, until: number, many: boolean): ChargePlan | null {
  const live = st.state.value === 'connected' ? st.status.value : null
  const last = st.history.value.at(-1)
  const soc = live?.soc ?? last?.soc
  const watts = st.driver.chargeSteps
  const limit = st.settings.value?.chargeLimit ?? 100
  if (!watts || soc === undefined || soc >= limit) return null
  const setW = st.settings.value?.acChargeW
  const minutes = (until - nowMs) / MIN
  const who = many ? stationName(st.deviceName.value, st.driver.model) : 'станцію'
  const by = said('о', until, nowMs)
  // Charging already: what it takes from the grid, and its own count to full, instead of what it would get.
  if (live && live.acIn > 0 && live.minutesToFull > 0) {
    const name = many ? who : 'Станція'
    const end = live.minutesToFull <= minutes
      ? `${limit} % ${said('о', nowMs + live.minutesToFull * MIN, nowMs)}, до відключення ${by} встигне`
      : `до відключення ${by} набере ≈${Math.round(soc + ((limit - soc) * minutes) / live.minutesToFull)} %`
    return { who, by, steps: [], note: '', charging: `${name} заряджається: бере ~${Math.round(live.acIn)} W — ${end}.` }
  }
  const steps: ChargePlan['steps'] = []
  const setAt = watts.findIndex((w) => w === setW) // -1 when not known: the row stops at the first that fills it
  // ponytail: linear at the set power, no charging losses and no taper near full, as the forecast above.
  for (const [i, w] of watts.entries()) {
    const rate = ((w / st.driver.capacityWh) * 100) / 60 // % a minute
    const full = soc + rate * minutes >= limit
    const set = w === setW
    const fullAt = nowMs + Math.ceil((limit - soc) / rate) * MIN
    steps.push({ w: `${w} W${set ? ' · як у станції' : ''}`, soc: full ? `${limit} % ${said('о', fullAt, nowMs)}` : `≈${Math.round(soc + rate * minutes)} %`, set, full })
    if (full && i >= setAt) break // the faster ones only fill it sooner; the station's own power is always shown
  }
  const seen = live ? '' : `Зараз ${Math.round(soc)} % — так сайт бачив станцію ${when(last!.t, nowMs)}. `
  return {
    who,
    by,
    steps,
    note: `${seen}Потужність зарядки міняється в станції або в BrightEMS.`,
  }
}
