import { steadyOutW } from './energy'
import { outages, type Point } from './history'
import { stationName } from './name'
import { ownNow } from './ownDraw'
import { aheadDay, atClock, clock, dayClock, formatDuration, nearClock } from './runway'
import { when } from './scenarios'
import { lightAt, nextChanges, type ScheduleDays } from './schedule'
import type { Station } from './station'
import { tr } from '../../i18n/tr'

// «Світло і заряд по годинах»: each published day of the DTEK schedule whole, hour by hour, with the stations' charge:
// as the site recorded it until now, then a forecast from the charge, the load and the grid charge now.

const MIN = 60_000
const HALF = 30 * MIN
const oClock = (t: number, nowMs: number) => atClock(new Date(t), nowMs)
const about = (t: number, nowMs: number) => nearClock(new Date(t), nowMs)

// The live F2400 took its set 900 W up to 85 %, then ~450 W to the end (CSV of 2026-12-11, 34 → 100 %).
// ponytail: seen at 900 W only — whether the step is at 85 % and 450 W at 1100 W too, a charge at that power would tell.
const TAPER_SOC = 85
const TAPER_W = 450
/** % a minute at w watts into capWh. */
const pace = (w: number, capWh: number) => ((w / capWh) * 100) / 60
/** A minute's charging at `rate` % a minute, slower from TAPER_SOC up. */
const taper = (soc: number, rate: number, capWh: number) => (soc >= TAPER_SOC ? Math.min(rate, pace(TAPER_W, capWh)) : rate)
/** Minutes from soc to `to` % at w watts. */
function minutesTo(soc: number, to: number, w: number, capWh: number): number {
  const knee = Math.max(soc, Math.min(to, TAPER_SOC))
  return (knee - soc) / pace(w, capWh) + (to - knee) / pace(Math.min(w, TAPER_W), capWh)
}
/** The charge after `minutes` at w watts from soc, not past `limit`. */
function chargeAfter(soc: number, minutes: number, w: number, capWh: number, limit: number): number {
  const toKnee = soc < TAPER_SOC ? (TAPER_SOC - soc) / pace(w, capWh) : 0
  if (minutes <= toKnee) return Math.min(limit, soc + pace(w, capWh) * minutes)
  return Math.min(limit, Math.max(soc, TAPER_SOC) + pace(Math.min(w, TAPER_W), capWh) * (minutes - toKnee))
}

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
  /**
   * Switched off: the W it takes from the battery in an outage after this one — the user switches it on for them —
   * as over the last outage the site recorded; null: none recorded, it stays as it is.
   */
  outageW?: number | null
}

/** An hour from t: the light at its start (null: nobody knows), the charge then (recorded or forecast); empty: a station at its discharge limit. */
export type Hour = { t: number; light: boolean | null; soc: number | null; empty: boolean }
/**
 * One day: its 24 hours and its outages, [from, to) cut at midnight; the titles say the real times, times the times alone
 * («08:00–12:00», «до 17:00», «з 22:00», '' — neither end is known). unknown: the hours of tomorrow of which nobody knows,
 * under an outage off the schedule with no return promised.
 */
export type DayView = { label: string; start: number; hours: Hour[]; outages: { from: number; to: number; title: string; times: string }[]; unknown?: { from: number; to: number } }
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
  /** The house's charge when the light next changes, the moment the verdict is about; null without a verdict. */
  socNext: number | null
  /** Every station switched off: when the site last saw them (the earliest), socNow is from then; null otherwise. */
  seenAt: number | null
  /** Folded: now, then the next two things that happen. */
  chain: Step[]
  /** When the next outage starts while there is power now, to charge by; null in an outage or with none ahead. */
  chargeBy: number | null
  /** «На кожне відключення»: the one now and those ahead in the published days; empty when the charge is not counted. */
  needs: Need[]
}
/**
 * An outage (the one now from now on): the house's charge it needs at its start (down to the discharge limits), what there
 * will be, %; tip: when short. when: «зараз — до 17:00», «завтра 08:00–12:00»; span: the same inside a sentence, «зараз до 17:00».
 */
export type Need = { from: number; to: number; when: string; now: boolean; span: string; need: number; will: number; ok: boolean; tip: string }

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
function lastSeen(st: Station, nowMs: number, days: ScheduleDays): Battery | null {
  const h = st.history.value
  const cap = st.driver.capacityWh
  const last = h.at(-1)
  if (!last) return null
  const set = st.settings.value
  const plugged = pluggedBefore(h, days)
  // The last outage of half an hour or more: a short blink says little of the load.
  const o = outages(h, nowMs, cap).find((x) => x.end !== null && x.minutes >= 30)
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
    // What the battery lost, the appliances and the station itself: the charge it fell by.
    outageW: o && o.socFrom > o.socTo ? Math.round((((o.socFrom - o.socTo) / 100) * cap * 60) / o.minutes) : null,
  }
}

/** A station as a Battery: on line from its reading now; switched off from what the site last saw. */
export function batteryOf(st: Station, nowMs: number, days: ScheduleDays): Battery | null {
  const s = st.status.value
  if (!s || !st.live.value) return lastSeen(st, nowMs, days)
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
    loadW: steadyOutW(s),
    ownW: ownNow(s, cap, st.driver.id, st.driver.acOn?.(s), outages(st.history.value, nowMs, cap)),
    plugged,
  }
}

/**
 * Everything the card shows: today and tomorrow when published. lightNow: whether the stations on line see the grid (null:
 * none on line); from the half hour now it holds until the schedule next changes, so an outage off the schedule lasts at
 * least that long — but not past midnight: of tomorrow nobody knows then. promised: when the light is due back, as the user
 * typed it in; in an outage it wins over the schedule. recorded: the house's charge at a past moment as the site recorded
 * it, null when it was closed.
 */
export function houseForecast(
  days: ScheduleDays,
  nowMs: number,
  lightNow: boolean | null,
  batteries: Battery[],
  recorded: (t: number) => number | null = () => null,
  promised: number | null = null,
): Forecast {
  const now = new Date(nowMs)
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime()
  const change = nextChanges(days, nowMs, 1)[0]?.at.getTime() ?? Infinity
  const half = Math.floor(nowMs / HALF) * HALF
  const plan = lightAt(days, nowMs)
  const offSchedule = lightNow === false && plan === true
  const back = promised !== null && promised > nowMs && plan !== null && (lightNow ?? plan) === false ? promised : null
  const whole = (t: number) => Math.ceil(t / HALF) * HALF
  const light = (t: number) => {
    const s = lightAt(days, t)
    if (t < half) return s
    if (back !== null) {
      if (t < back) return false
      // Back until the schedule next changes; in a day not published yet, known for the half hour it comes back in.
      return s === null ? (t < whole(back) + HALF ? true : null) : t < change || s
    }
    if (s === null || lightNow === null || t >= change) return s
    return offSchedule && t >= tomorrow ? null : lightNow
  }
  const next = (t: number) => Math.floor(t / HALF) * HALF + HALF
  // Light from the half hour b on: from the very minute promised, when that is what brings it back.
  const turn = (b: number) => (back !== null && b - HALF < back && back < b && light(back) ? back : b)
  // When the power comes back after t; null when nobody knows.
  const backAt = (t: number) => {
    for (let b = next(t); ; b += HALF) {
      const l = light(b)
      if (l !== false) return l === null ? null : turn(b)
    }
  }

  const views: DayView[] = []
  let viewsEnd = nowMs
  for (let d = 0; d < 2; d++) {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() + d).getTime()
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + d + 1).getTime()
    if (lightAt(days, start) === null) break
    const outages: DayView['outages'] = []
    for (let b = start; b < end; b += HALF) {
      if (light(b) !== false) continue
      let last = b
      while (last < end && light(last) === false) last += HALF
      const to = turn(last)
      const lit = to < end ? to : backAt(last - HALF)
      const till = lit === null ? '' : clock(new Date(lit))
      // Begun the day before, or off the schedule now: when it went is not known here.
      const since = (b === start && light(b - HALF) === false) || (offSchedule && b <= nowMs && nowMs < to)
      const from = clock(new Date(b))
      const times = since ? (till ? tr`до ${till}` : '') : till ? `${from}–${till}` : tr`з ${from}`
      outages.push({ from: b, to, title: times ? tr`Без світла ${times}` : tr`Без світла`, times })
      b = last
    }
    const hours = Array.from({ length: 24 }, (_, h) => {
      const t = new Date(now.getFullYear(), now.getMonth(), now.getDate() + d, h).getTime()
      return { t, light: light(t), soc: t <= nowMs ? recorded(t) : null, empty: false }
    })
    const unknown = d && offSchedule && back === null && change > start ? { from: start, to: Math.min(change, end) } : undefined
    views.push({ label: d ? tr`Завтра` : tr`Сьогодні`, start, hours, outages, unknown })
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
  const from = target ? oClock(target.start, nowMs) : ''
  const From = from && `${from[0].toUpperCase()}${from.slice(1)}`
  const lead = !target
    ? views.length ? tr`Відключень за графіком найближчим часом немає.` : ''
    : target.now
      ? target.end
        ? target.end === back ? tr`Зараз світла немає — обіцяють повернути ${oClock(target.end, nowMs)}.` : tr`Зараз світла немає — за графіком повернеться ${oClock(target.end, nowMs)}.`
        : offSchedule ? tr`Зараз світла немає — це поза графіком, тож коли повернеться, невідомо.` : tr`Зараз світла немає.`
      : target.end ? tr`${From} світло зникне на ${formatDuration((target.end - target.start) / MIN)}.` : tr`${From} світло зникне.`

  const many = batteries.length > 1
  const cap = batteries.reduce((a, b) => a + b.capacityWh, 0)
  const socNow = cap ? Math.round(batteries.reduce((a, b) => a + b.soc * b.capacityWh, 0) / cap) : null
  const seenAt = batteries.length && batteries.every((b) => b.seenAt !== undefined) ? Math.min(...batteries.map((b) => b.seenAt!)) : null
  // Folded: now (since when, by the schedule), then the next changes of the light and stations running out, by time.
  const chainOf = (houseAt: ((t: number) => number) | null, runOut: { b: Battery; empty: number[] }[]): Step[] => {
    const pc = (s: number | null, approx = true) => (s === null ? '' : ` · ${approx ? '≈' : ''}${s} %`)
    // Switched off, the charge now is the one last seen: «62 % о 11:40», another day «62 % вчора о 11:40».
    const seen = seenAt === null ? '' : new Date(seenAt).toDateString() === new Date(nowMs).toDateString() ? tr`о ${clock(new Date(seenAt))}` : when(seenAt, nowMs)
    const pcNow = socNow === null ? '' : `${pc(socNow, false)}${seen && ` ${seen}`}`
    const sched = lightNow === null
    let since: number | null = null
    if (l0 === false && !offSchedule) {
      let b = half
      while (light(b - HALF) === false) b -= HALF
      if (light(b - HALF) !== null) since = b
    }
    const chain: Step[] = [
      l0 === false
        ? { icon: 'off', when: since === null ? tr`зараз` : tr`зараз · з ${clock(new Date(since))}`, text: (sched ? tr`за графіком без світла` : tr`без світла`) + pcNow, warn: false }
        : { icon: 'on', when: tr`зараз`, text: (sched ? tr`за графіком світло є` : tr`світло є`) + pcNow, warn: false },
    ]
    const events: { t: number; step: Step }[] = []
    let last = l0
    for (let t = next(nowMs), l = light(t); l !== null; t += HALF, l = light(t)) {
      if (l === last) continue
      last = l
      const back = l ? null : backAt(t)
      const text = l ? tr`світло повернеться` : back ? tr`світло зникне на ${formatDuration((back - t) / MIN)}` : tr`світло зникне`
      const e = l ? turn(t) : t
      events.push({ t: e, step: { icon: l ? 'on' : 'off', when: oClock(e, nowMs), text: text + pc(houseAt ? houseAt(e) : null), warn: false } })
    }
    for (const x of runOut)
      for (const e of x.empty)
        events.push({ t: e, step: { icon: 'empty', when: about(e, nowMs), text: many ? tr`${x.b.name} сяде до ${x.b.dischargeLimit} %` : tr`станція сяде до ${x.b.dischargeLimit} %`, warn: true } })
    chain.push(...events.sort((a, b) => a.t - b.t).slice(0, 2).map((e) => e.step))
    // Nothing more known: an outage off the schedule, the schedule is not out yet, or it holds no more outages.
    if (chain.length < 3)
      chain.push(
        offSchedule && !target?.end
          ? { icon: 'later', when: tr`далі`, text: tr`коли повернеться — невідомо`, warn: false }
          : views.length < 2 || !last
          ? { icon: 'later', when: views.length < 2 ? tr`завтра` : tr`післязавтра`, text: tr`графік ще не вийшов`, warn: false }
          : { icon: 'later', when: tr`до кінця завтра`, text: events.length ? tr`більше без відключень` : tr`без відключень`, warn: false },
      )
    return chain
  }

  const chargeBy = target && !target.now ? target.start : null
  const charge: Forecast['charge'] = !batteries.length ? 'offline' : batteries.some((b) => b.ownW === null) ? 'unknown' : 'ok'
  if (charge !== 'ok') return { days: views, lead, verdict: null, charge, socNow, socNext: null, seenAt, chain: chainOf(null, []), chargeBy, needs: [] }

  // Minute by minute, each station on its own (one may run out while another lasts). A station switched off feeds
  // nothing in the outage now; in the ones after the power is back it is on again and takes its outageW.
  const known = views.find((v) => v.unknown)?.unknown?.from ?? Infinity
  const until = Math.min(known, Math.max(viewsEnd, target?.end ?? 0))
  const steps = Math.ceil((until - nowMs) / MIN)
  const relit = l0 === false ? (target?.end ?? Infinity) : nowMs
  const drawW = (b: Battery, t: number) => (t >= relit && b.outageW != null ? b.outageW : b.loadW + b.ownW!)
  const sims = batteries.map((b) => {
    const soc = [b.soc]
    const empty: number[] = []
    let s = b.soc
    let dry = false
    for (let i = 0; i < steps; i++) {
      const t = nowMs + i * MIN
      if (light(t) !== false) {
        s = Math.max(s, Math.min(b.chargeLimit, s + taper(s, b.chargeRate, b.capacityWh)))
        dry = false
      } else {
        const was = s
        if ((s -= ((drawW(b, t) / b.capacityWh) * 100) / 60) <= b.dischargeLimit) {
          if (!dry) empty.push(t + MIN) // the sockets go off here
          s = Math.min(was, b.dischargeLimit) // already below it, the station stopped there: it stays, not pushed up
          dry = true
        }
      }
      soc.push(s)
    }
    return { b, soc, empty }
  })
  const idx = (t: number) => Math.min(steps, Math.round((t - nowMs) / MIN))
  const house = (t: number) => Math.round(sims.reduce((a, x) => a + x.soc[idx(t)] * x.b.capacityWh, 0) / cap)
  for (const h of views.flatMap((v) => v.hours))
    if (h.t > nowMs && h.t < known) {
      h.soc = house(h.t)
      h.empty = sims.some((x) => x.soc[idx(h.t)] <= x.b.dischargeLimit)
    }

  // The load that would last from `start` to `end` on the station that runs out; its own W from the battery is not
  // known while it is off (ponytail: 0 then, the answer a little high).
  const maxLoad = (x: (typeof sims)[number], start: number, end: number) => {
    const usableWh = ((x.soc[idx(start)] - x.b.dischargeLimit) / 100) * x.b.capacityWh
    return Math.floor(((usableWh * 60) / ((end - start) / MIN) - x.b.ownW!) / 10) * 10
  }
  const shortIn = (start: number, end: number) => sims.map((x) => ({ ...x, e: x.empty.find((e) => e > start && e < end) })).find((x) => x.e !== undefined)
  // Every station switched off feeds nothing in the outage now: «вистачить» would say nothing; with one on line, for
  // it. In one ahead, when what each takes then is known.
  const counted = (now: boolean) => seenAt === null || (!now && batteries.every((b) => b.seenAt === undefined || b.outageW != null))

  let verdict: Forecast['verdict'] = null
  let socNext: number | null = null
  if (target?.end && counted(target.now)) {
    const { start, end } = target
    socNext = house(target.now ? end : start)
    const bad = shortIn(start, end)
    if (!bad) {
      const back = oClock(end, nowMs)
      const [from, then] = [house(start), house(end)]
      verdict = {
        ok: true,
        head: tr`Заряду вистачить:`,
        text: target.now
          ? many ? tr`коли світло повернеться ${back}, у станціях буде близько ${then} %.` : tr`коли світло повернеться ${back}, у станції буде близько ${then} %.`
          : many
            ? tr`${oClock(start, nowMs)} у станціях буде близько ${from} %, а коли світло повернеться ${back} — близько ${then} %.`
            : tr`${oClock(start, nowMs)} у станції буде близько ${from} %, а коли світло повернеться ${back} — близько ${then} %.`,
      }
    } else {
      const b = bad.b
      const maxLoadW = maxLoad(bad, start, end)
      // The name is the user's and is not declined: «станції «Кухня»».
      const fix =
        maxLoadW < 10 ? tr`Навіть без навантаження не вистачить.`
        : many ? tr`Щоб вистачило, тримайте навантаження станції «${b.name}» до ${maxLoadW} W.`
        : tr`Щоб вистачило, тримайте навантаження до ${maxLoadW} W.`
      const [at, dark] = [about(bad.e!, nowMs), formatDuration((end - bad.e!) / MIN)]
      const ends = many
        ? tr`${at} ${b.name} розрядиться до ${b.dischargeLimit} % і вимкне розетки — за ${dark} до світла.`
        : tr`${at} станція розрядиться до ${b.dischargeLimit} % і вимкне розетки — за ${dark} до світла.`
      verdict = {
        ok: false,
        head: tr`Заряду не вистачить:`,
        text: `${ends} ${fix}`,
      }
    }
  }

  // «На кожне відключення»: the one now from now, then each ahead whose end is published.
  const runs: { start: number; end: number; now: boolean }[] = []
  if (l0 === false && target?.end) runs.push({ start: nowMs, end: target.end, now: true })
  for (let t = l0 === false ? whole(target?.end ?? Infinity) : next(nowMs), l = light(t); l !== null; t += HALF, l = light(t)) {
    if (l) continue
    const end = backAt(t)
    if (end === null) break
    runs.push({ start: t, end, now: false })
    t = end - HALF
  }
  const dayWord = (t: number) => aheadDay(new Date(t), nowMs) || tr`сьогодні`
  const needs: Need[] = runs
    .filter((r) => counted(r.now))
    .map(({ start, end, now }) => {
      const minutes = (end - start) / MIN
      const bad = shortIn(start, end)
      // Several stations do not share their charge: a row that falls short is about the station that does, or the
      // house's sum would say there is enough next to the ✗.
      const who = many && bad ? [bad.b] : batteries
      // The discharge limit, and what the outage takes at the load it will have — over their capacity.
      const needWh = who.reduce((a, b) => a + (b.dischargeLimit / 100) * b.capacityWh + (drawW(b, start) * minutes) / 60, 0)
      const need = Math.ceil((needWh / who.reduce((a, b) => a + b.capacityWh, 0)) * 100)
      const load = bad ? maxLoad(bad, start, end) : 0
      const one = many && bad ? bad.b.name : null
      // Ahead there is power to charge by then; in the one now only the load can change.
      const by = clock(new Date(start))
      const charge = now || need > 100 ? '' : one !== null ? tr`зарядіть станцію «${one}» до ${need} % до ${by}` : tr`зарядіть до ${need} % до ${by}`
      const keep =
        load < 10 ? ''
        : one !== null ? tr`тримайте навантаження станції «${one}» до ${load} W`
        : charge ? tr`тримайте до ${load} W`
        : tr`тримайте навантаження до ${load} W`
      const [till, span] = [dayClock(new Date(end), nowMs), `${dayWord(start)} ${clock(new Date(start))}–${clock(new Date(end))}`]
      return {
        from: start,
        to: end,
        when: now ? tr`зараз — до ${till}` : span,
        now,
        span: now ? tr`зараз до ${till}` : span,
        need,
        will: many && bad ? Math.round(bad.soc[idx(start)]) : house(start),
        ok: !bad,
        tip: !bad ? '' : charge && keep ? tr`${charge} або ${keep}` : charge || keep || tr`не вистачить навіть без навантаження`,
      }
    })
  return { days: views, lead, verdict, charge, socNow, socNext, seenAt, chain: chainOf(house, sims), chargeBy, needs }
}

/** «Якщо поставити на зарядку зараз»: what each grid charge power of a station gives by the next outage. */
/** charging: the station charges already — what it takes and when it is full, said instead of the row. */
export type ChargePlan = { who: string; by: string; steps: { w: string; soc: string; set: boolean; full: boolean }[]; note: string; charging?: string }

/**
 * A station's plan to charge by `until`: from its charge now, or as the site last saw it when it is off (the user
 * switches it off between outages). null: its powers or its charge not known, or nothing to charge.
 */
export function chargePlan(st: Station, nowMs: number, until: number, many: boolean): ChargePlan | null {
  const live = st.live.value ? st.status.value : null
  const last = st.history.value.at(-1)
  const soc = live?.soc ?? last?.soc
  const watts = st.driver.chargeSteps
  const limit = st.settings.value?.chargeLimit ?? 100
  if (!watts || soc === undefined || soc >= limit) return null
  const setW = st.settings.value?.acChargeW
  const minutes = (until - nowMs) / MIN
  const who = many ? stationName(st.deviceName.value, st.driver.model) : tr`станцію`
  const by = oClock(until, nowMs)
  // Charging already: what it takes from the grid, and its own count to full, instead of what it would get.
  if (live && live.acIn > 0 && live.minutesToFull > 0) {
    const name = many ? who : tr`Станція¦підмет`
    const w = Math.round(live.acIn)
    const charging = live.minutesToFull <= minutes
      ? tr`${name} заряджається: бере ~${w} W — ${limit} % ${oClock(nowMs + live.minutesToFull * MIN, nowMs)}, до відключення ${by} встигне.`
      : tr`${name} заряджається: бере ~${w} W — до відключення ${by} набере ≈${Math.round(soc + ((limit - soc) * minutes) / live.minutesToFull)} %.`
    return { who, by, steps: [], note: '', charging }
  }
  const steps: ChargePlan['steps'] = []
  const setAt = watts.findIndex((w) => w === setW) // -1 when not known: the row stops at the first that fills it
  // ponytail: at the set power with the taper from 96 %, no charging losses, as the forecast above.
  const cap = st.driver.capacityWh
  for (const [i, w] of watts.entries()) {
    const toFull = minutesTo(soc, limit, w, cap)
    const full = toFull <= minutes
    const set = w === setW
    const fullAt = nowMs + Math.ceil(toFull) * MIN
    steps.push({ w: set ? tr`${w} W · як у станції` : `${w} W`, soc: full ? `${limit} % ${oClock(fullAt, nowMs)}` : `≈${Math.round(chargeAfter(soc, minutes, w, cap, limit))} %`, set, full })
    if (full && i >= setAt) break // the faster ones only fill it sooner; the station's own power is always shown
  }
  const seen = live ? '' : `${tr`Зараз ${Math.round(soc)} % — так сайт бачив станцію ${when(last!.t, nowMs)}.`} `
  return {
    who,
    by,
    steps,
    note: seen + tr`Потужність зарядки міняється в станції або в BrightEMS.`,
  }
}
