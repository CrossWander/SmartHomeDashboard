import { effectScope, onScopeDispose, ref, watch, type Ref } from 'vue'
import { outages, type Outage, type Point } from './history'
import { stationName } from './name'
import { returnMoment } from './powerReturn'
import { lightAt, nextOutage, plannedAt, useSchedule, type ScheduleDays } from './schedule'
import type { Reading, StationSettings } from './types'
import { atClock, clock, dayClock, formatDuration, runwayOf, vsPowerReturn } from './runway'
import type { ConnState, Station } from './station'
import { sendTelegram } from './telegram'
import { locale } from '../../i18n/lang'
import { num, tr } from '../../i18n/tr'

// Scenarios: notifications the site sends by itself when something changes — a fixed list of nine, each with
// its switch and threshold. The engine checks "when all conditions hold"; with Home Assistant the rules can
// grow conditions and actions of their own.

export type Condition =
  | { kind: 'socBelow'; pct: number }
  | { kind: 'socAbove'; pct: number }
  | { kind: 'gridOff'; min: number }
  | { kind: 'gridOn'; min: number }
  | { kind: 'shortOfReturn' }
  | { kind: 'charged' }
  | { kind: 'linkLost'; min: number }
  | { kind: 'outageSoon'; min: number }
  | { kind: 'socketsIdle'; min: number }
  | { kind: 'fault' }
export interface Rule {
  id: string
  on: boolean
  when: Condition[]
  /** "Не частіше ніж раз на N хв"; 0 = no limit. */
  everyMin: number
}

/** What the conditions are checked against. */
export interface Ctx {
  now: number
  status: Reading | null
  settings: StationSettings | null
  state: ConnState
  lastUpdate: number | null
  /** Start of the current outage, from the minute history; null when unknown or the grid is on. */
  gridOffSince: number | null
  /** End of the last outage; null when unknown or the grid is off. */
  gridOnSince: number | null
  returnAt: Date | null
  /** The DTEK queue set in «Налаштування» ('' none), and the start of its next planned outage. */
  queue: string
  nextOutage: Date | null
  /** The outage going on now (or from now): by the schedule, off it, null not known — no queue, or the day not published. */
  planned: boolean | null
  /** What the AC sockets give, W (null: off or cannot be told), and since when they take next to nothing. */
  acOutW: number | null
  socketsIdleSince: number | null
}

const MIN = 60_000
const mins = (ms: number) => formatDuration(Math.floor(ms / MIN))

/**
 * A condition this version knows, with its number in range. Others (an emptied field, a kind a newer
 * version saved) are kept as they are but never hold.
 */
export function known(c: Condition): boolean {
  const n = (v: unknown, max: number) => typeof v === 'number' && v >= 0 && v <= max
  switch (c?.kind) {
    case 'socBelow': case 'socAbove': return n(c.pct, 100)
    case 'gridOff': case 'gridOn': case 'linkLost': case 'outageSoon': case 'socketsIdle': return n(c.min, 1440)
    case 'shortOfReturn': case 'charged': case 'fault': return true
    default: return false
  }
}

/**
 * Is the condition true now, and why — in words for "Чекає: …" and "Що станеться".
 * ok: null when it cannot be told: old numbers while the link is down, or how long the grid has been off unknown.
 */
export function checkCondition(c: Condition, x: Ctx): { ok: boolean | null; why: string } {
  const s = x.status
  if (!known(c)) return { ok: false, why: tr`умова, якої ця версія сайту не знає` }
  if (c.kind === 'linkLost') {
    if (x.state === 'connected') return { ok: false, why: tr`станція на зв’язку` }
    if (x.state === 'idle') return { ok: false, why: tr`станцію відключено вручну` }
    if (x.lastUpdate === null) return { ok: false, why: tr`станцію ще не підключали` }
    const lost = x.now - x.lastUpdate
    return lost >= c.min * MIN
      ? { ok: true, why: tr`немає зв’язку ${mins(lost)}` }
      : { ok: false, why: tr`немає зв’язку ${mins(lost)}, спрацює після ${c.min} хв` }
  }
  if (!s) return { ok: null, why: tr`немає даних від станції` }
  if (x.state !== 'connected') return { ok: null, why: x.state === 'idle' ? tr`станцію не підключено` : tr`немає зв’язку зі станцією` }
  switch (c.kind) {
    case 'socBelow':
      return s.soc <= c.pct ? { ok: true, why: tr`заряд ${num(s.soc)} %` } : { ok: false, why: tr`заряд ${num(s.soc)} %, спрацює на ${c.pct} %` }
    case 'socAbove':
      return s.soc >= c.pct ? { ok: true, why: tr`заряд ${num(s.soc)} %` } : { ok: false, why: tr`заряд ${num(s.soc)} %, спрацює на ${c.pct} %` }
    case 'gridOff': {
      if (s.gridHz > 0) return { ok: false, why: tr`світло є` }
      const since = x.gridOffSince
      if (since === null) return c.min === 0 ? { ok: true, why: tr`світла немає` } : { ok: null, why: tr`світла немає, але відколи — невідомо` }
      const ms = x.now - since
      return ms >= c.min * MIN ? { ok: true, why: tr`світла немає вже ${mins(ms)}` } : { ok: false, why: tr`світла немає ${mins(ms)}, спрацює після ${c.min} хв` }
    }
    case 'gridOn': {
      if (s.gridHz === 0) return { ok: false, why: tr`світла немає` }
      const since = x.gridOnSince
      if (since === null) return c.min === 0 ? { ok: true, why: tr`світло є` } : { ok: null, why: tr`світло є, але відколи — невідомо` }
      const ms = x.now - since
      return ms >= c.min * MIN ? { ok: true, why: tr`світло є вже ${mins(ms)}` } : { ok: false, why: tr`світло є ${mins(ms)}, спрацює після ${c.min} хв` }
    }
    case 'shortOfReturn': {
      if (!x.returnAt) return { ok: false, why: tr`не вказано, коли дадуть світло` }
      if (s.gridHz > 0) return { ok: false, why: tr`світло є` }
      const r = runwayOf(s, x.now)
      if (r.kind !== 'discharging') return { ok: false, why: tr`станція не розряджається` }
      const vs = vsPowerReturn(r.minutesLeft, s.outTotal, x.now, x.returnAt)
      const light = dayClock(x.returnAt, x.now)
      return vs.reaches
        ? { ok: false, why: tr`станція дотягне до світла ~${light} із запасом ${formatDuration(vs.marginMin)}` }
        : { ok: true, why: tr`станції вистачить до ${dayClock(r.until, x.now)}, світло ~${light}` }
    }
    case 'outageSoon': {
      if (!x.queue) return { ok: false, why: tr`не вказано черги відключень` }
      const at = x.nextOutage
      if (!at) return { ok: false, why: tr`відключень за графіком попереду немає` }
      // Fires once per outage: when it starts, the next one is further than N minutes and the condition drops.
      return at.getTime() - x.now <= c.min * MIN
        ? { ok: true, why: tr`за графіком світло зникне о ${clock(at)}` }
        : { ok: false, why: tr`наступне відключення за графіком ${atClock(at, x.now)}` }
    }
    case 'socketsIdle': {
      if (x.acOutW === null) return { ok: false, why: tr`розетки вимкнені або не видно, скільки вони беруть` }
      if (x.socketsIdleSince === null) return { ok: false, why: tr`розетки беруть ${x.acOutW} W` }
      const idle = x.now - x.socketsIdleSince
      return idle >= c.min * MIN
        ? { ok: true, why: tr`розетки нічого не беруть уже ${mins(idle)}` }
        : { ok: false, why: tr`розетки нічого не беруть ${mins(idle)}, спрацює після ${c.min} хв` }
    }
    case 'charged': {
      // The limit comes with the settings, read a minute or so after the status: until then it cannot be told, or a
      // station full at its limit would seem below 100 % and «get charged» at every opening.
      if (!x.settings) return { ok: null, why: tr`заряд ${num(s.soc)} %, межа ще невідома` }
      const limit = x.settings.chargeLimit ?? 100
      return s.soc >= limit ? { ok: true, why: tr`заряджено до ${num(limit)} %` } : { ok: false, why: tr`заряд ${num(s.soc)} %, межа ${num(limit)} %` }
    }
    case 'fault': {
      const f = s.faults ?? []
      return f.length ? { ok: true, why: f.join('; ') } : { ok: false, why: tr`станція не повідомляє про помилки` }
    }
  }
}

/** The condition as a short chip, as on the mockup: "світла немає 5 хв". */
export function describeCondition(c: Condition): string {
  if (!known(c)) return tr`невідома умова`
  switch (c.kind) {
    case 'socBelow': return tr`заряд станції нижче ${c.pct} %`
    case 'socAbove': return tr`заряд станції вище ${c.pct} %`
    case 'gridOff': return c.min ? tr`світла немає ${c.min} хв` : tr`зникло світло`
    case 'gridOn': return c.min ? tr`світло є ${c.min} хв` : tr`повернулося світло`
    case 'shortOfReturn': return tr`станція сяде раніше, ніж дадуть світло`
    case 'charged': return tr`станцію заряджено до межі`
    case 'linkLost': return tr`немає зв’язку зі станцією ${c.min} хв`
    case 'outageSoon': return tr`за ${c.min} хв до відключення за графіком`
    case 'socketsIdle': return tr`розетки нічого не беруть ${c.min} хв`
    case 'fault': return tr`станція повідомила про помилку`
  }
}

/**
 * The notification's text when the condition comes true; s: the reading that made it true, for what the station says;
 * last: the outage the grid came back from (lastOutage), for what it took; x: the moment, for the schedule.
 */
export function messageOf(c: Condition, s: Reading | null = null, last: Outage | null = null, x: Ctx | null = null): string {
  switch (c.kind) {
    case 'socBelow': return tr`Заряд станції нижче ${c.pct} %`
    case 'socAbove': return tr`Заряд станції вище ${c.pct} %`
    case 'gridOff':
      if (x?.planned === false)
        return x.nextOutage
          ? tr`Зникло світло поза графіком — за графіком світло мало бути до ${dayClock(x.nextOutage, x.now)}. Станція працює від батареї`
          : tr`Зникло світло поза графіком. Станція працює від батареї`
      if (x?.planned)
        return x.returnAt
          ? tr`Зникло світло за графіком — повернеться ~${dayClock(x.returnAt, x.now)}. Станція працює від батареї`
          : tr`Зникло світло за графіком. Станція працює від батареї`
      return tr`Зникло світло — станція працює від батареї`
    case 'gridOn':
      if (!last) return tr`Світло повернулося`
      return tr`Світло повернулося. Його не було ${formatDuration(last.minutes)}: витрачено ${num(last.usedKWh, 2)} kWh, заряд ${Math.round(last.socFrom)} → ${Math.round(last.socTo)} %`
    case 'shortOfReturn': return tr`Станція сяде раніше, ніж дадуть світло — зменште навантаження`
    case 'charged': return tr`Станцію заряджено до межі`
    case 'linkLost': return tr`Немає зв’язку зі станцією ${c.min} хв`
    case 'outageSoon': return tr`За ${c.min} хв за графіком зникне світло — перевірте заряд станції`
    case 'socketsIdle': return tr`Розетки ввімкнені, але нічого не беруть — інвертор даремно витрачає заряд. Вимкніть розетки.`
    case 'fault': return tr`Станція повідомляє про помилку: ${(s?.faults ?? []).join('; ')}`
  }
}

/**
 * One check of every rule. A rule fires when all its conditions turn true together, not on every
 * check while they stay true, and not more often than everyMin. The first check of a rule only
 * remembers its state, so opening the site with a condition already true does not fire it. While a
 * condition cannot be told (see checkCondition) the last known state stays.
 */
export function stepRules(rules: Rule[], was: Record<string, boolean>, firedAt: Record<string, number>, x: Ctx) {
  const nextWas: Record<string, boolean> = {}
  const nextFired = { ...firedAt }
  const fired: { rule: Rule }[] = []
  for (const r of rules) {
    const oks = r.when.map((c) => checkCondition(c, x).ok)
    const all = !oks.length || oks.includes(false) ? false : oks.includes(null) ? null : true
    if (all === null) {
      if (r.id in was) nextWas[r.id] = was[r.id]
      continue
    }
    nextWas[r.id] = all
    if (!(r.id in was) || was[r.id] || !all || !r.on) continue
    const last = firedAt[r.id]
    if (last !== undefined && r.everyMin && x.now - last < r.everyMin * MIN) continue
    nextFired[r.id] = x.now
    fired.push({ rule: r })
  }
  return { was: nextWas, firedAt: nextFired, fired }
}

/** "сьогодні о 12:05", "вчора о 22:32", "28 листопада о 22:32". */
const DAY = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' })
export function when(t: number, nowMs: number): string {
  const midnight = (ms: number) => new Date(new Date(ms).toDateString()).getTime()
  const days = Math.round((midnight(nowMs) - midnight(t)) / 86_400_000)
  const at = clock(new Date(t))
  return days === 0 ? tr`сьогодні о ${at}` : days === 1 ? tr`вчора о ${at}` : tr`${DAY.format(t)} о ${at}`
}

/** When each rule's conditions came true, as the page saw it: kept while they hold, dropped when they stop. */
export function sinceOf(prev: Record<string, number>, was: Record<string, boolean>, now: number): Record<string, number> {
  const out: Record<string, number> = {}
  for (const [id, v] of Object.entries(was)) if (v) out[id] = prev[id] ?? now
  return out
}

/**
 * The line under a rule's name: waiting for what, or when it fired.
 * since: when its conditions came true this time (sinceOf), null when they do not hold or it is not known.
 */
export function ruleState(r: Rule, firedAt: number | null, since: number | null, x: Ctx): { text: string; tone: 'muted' | 'normal' | 'warn' } {
  if (!r.on) return { text: tr`Вимкнено — не спрацює`, tone: 'muted' }
  if (!r.when.length) return { text: tr`Немає умов — не спрацює`, tone: 'muted' }
  const checks = r.when.map((c) => checkCondition(c, x))
  const failing = checks.find((c) => !c.ok)
  // Amber only for a firing of this time the conditions hold, not for one from an earlier time.
  if (!failing && firedAt !== null && since !== null && firedAt >= since) return { text: tr`Спрацював ${when(firedAt, x.now)}`, tone: 'warn' }
  const last = firedAt !== null ? ` · ${tr`востаннє ${when(firedAt, x.now)}`}` : ''
  // True already when the site opened, or held back: it fires on the next change, not now.
  if (!failing) return { text: tr`Зараз ${checks.map((c) => c.why).join(', ')} — спрацює наступного разу` + last, tone: 'normal' }
  return { text: tr`Чекає: ${failing.why}` + last, tone: 'normal' }
}

// Under this the sockets count as taking nothing: a charger left plugged in without a laptop draws a watt or two.
const IDLE_W = 5

/** Since when the sockets take next to nothing: kept while they do, null once they take more or it cannot be told. */
export const trackIdle = (prev: number | null, acOutW: number | null, now: number) => (acOutW !== null && acOutW < IDLE_W ? (prev ?? now) : null)

/** The grid as the live samples saw it: on or off, and since when — null until a change was seen. */
export type LiveGrid = { on: boolean; since: number | null; at: number }
const GAP = 30_000 // samples come every 3 s: a longer pause is a lost link

export function trackGrid(prev: LiveGrid | null, on: boolean, now: number): LiveGrid {
  // After a gap what happened in it is unknown: the start is unknown again.
  if (!prev || now - prev.at > GAP) return { on, since: null, at: now }
  return { on, since: on === prev.on ? prev.since : now, at: now }
}

/**
 * Since when the grid is off (current outage) or on (end of the last one). The live samples go first:
 * they see a short blink the minute history leaves out.
 */
export function gridSince(history: Point[], nowMs: number, live: LiveGrid | null = null): { off: number | null; on: number | null } {
  if (live && live.since !== null) return live.on ? { off: null, on: live.since } : { off: live.since, on: null }
  const last = outages(history, nowMs)[0]
  if (!last) return { off: null, on: null }
  return last.end === null ? { off: last.start, on: null } : { off: null, on: last.end }
}

/**
 * When the light came back, out of an outage of the schedule; null when it cannot be told. The grid is seen again also
 * when the charger is put back in the socket: so there was none for half an hour at least, the least of the schedule, and
 * by the schedule no light in the half hour before. The site saw it come back, and since then was never away for so long
 * that an outage could have passed unseen.
 */
export function litSince(history: Point[], days: ScheduleDays, nowMs: number): number | null {
  const last = outages(history, nowMs)[0]
  if (!last || last.end === null || last.end - last.start < 30 * MIN) return null
  const on = last.end
  if (![1, 30].some((min) => lightAt(days, on - min * MIN) === false)) return null
  const seen = [on, ...history.filter((p) => p.t >= on).map((p) => p.t), nowMs]
  return seen.every((t, i) => !i || t - seen[i - 1] < (i === 1 ? 4 : 30) * MIN) ? on : null
}

/**
 * The outage the grid came back from at gridOnSince, as the minute history saw it; null when it missed it — a blink
 * shorter than a minute, the site closed meanwhile — or the grid is still off.
 */
export function lastOutage(history: Point[], x: Ctx, capacityWh: number): Outage | null {
  const o = outages(history, x.now, capacityWh)[0]
  return o?.end != null && x.gridOnSince !== null && Math.abs(o.end - x.gridOnSince) <= 3 * MIN ? o : null
}

// The notification settings before scenarios existed; turned into rules once.
interface OldPrefs { low: boolean; lowAt: number; gridLost: boolean; full: boolean }
const OLD_DEFAULTS: OldPrefs = { low: true, lowAt: 20, gridLost: true, full: false }

export function rulesFromPrefs(p: OldPrefs): Rule[] {
  const lowAt = typeof p.lowAt === 'number' && p.lowAt >= 0 && p.lowAt <= 100 ? p.lowAt : OLD_DEFAULTS.lowAt
  return [
    { id: 'low', on: p.low, when: [{ kind: 'socBelow', pct: lowAt }], everyMin: 30 },
    { id: 'grid-lost', on: p.gridLost, when: [{ kind: 'gridOff', min: 0 }], everyMin: 30 },
    { id: 'charged', on: p.full, when: [{ kind: 'charged' }], everyMin: 30 },
    { id: 'short', on: true, when: [{ kind: 'shortOfReturn' }], everyMin: 30 },
  ]
}

/** The nine notifications, in the order of the page, with their defaults. */
export const BUILTIN: Rule[] = [
  { id: 'fault', on: true, when: [{ kind: 'fault' }], everyMin: 30 },
  { id: 'low', on: true, when: [{ kind: 'socBelow', pct: 20 }], everyMin: 30 },
  { id: 'grid-lost', on: true, when: [{ kind: 'gridOff', min: 0 }], everyMin: 30 },
  { id: 'grid-back', on: true, when: [{ kind: 'gridOn', min: 2 }], everyMin: 30 },
  { id: 'charged', on: false, when: [{ kind: 'charged' }], everyMin: 30 },
  { id: 'short', on: true, when: [{ kind: 'shortOfReturn' }], everyMin: 30 },
  { id: 'outage-soon', on: true, when: [{ kind: 'outageSoon', min: 30 }], everyMin: 30 },
  { id: 'sockets-idle', on: true, when: [{ kind: 'socketsIdle', min: 15 }], everyMin: 30 },
  { id: 'link', on: false, when: [{ kind: 'linkLost', min: 10 }], everyMin: 30 },
]

// Stored in the browser: the rules (one set for every station), and when each last fired, per station.
const KEY = 'smd-scenarios'
const FIRED = 'smd-scenario-fired'
const OLD = 'smd-alerts'
const read = (key: string): unknown => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null')
  } catch {
    return null
  }
}
/** By station id, then by rule id. */
type PerStation = Record<string, Record<string, number>>
let store: { rules: Ref<Rule[]>; firedAt: Ref<PerStation>; since: Ref<PerStation> } | undefined
// The nine notifications with what is stored for them: the switch, the threshold (as typed, even emptied —
// it never fires until fixed) and the minutes between repeats. Anything else stored is left out.
function withSaved(saved: unknown): Rule[] {
  const list = Array.isArray(saved) ? saved : []
  return BUILTIN.map((b) => {
    const s = list.find((r) => r && typeof r === 'object' && r.id === b.id) as Partial<Rule> | undefined
    const c = Array.isArray(s?.when) ? s.when[0] : undefined
    return {
      id: b.id,
      on: typeof s?.on === 'boolean' ? s.on : b.on,
      when: c && typeof c === 'object' && c.kind === b.when[0].kind ? [c] : JSON.parse(JSON.stringify(b.when)),
      // Not a number of minutes ('' or below 0 from a file or the cloud) would mean no pause at all: the rule's own then.
      everyMin: typeof s?.everyMin === 'number' && s.everyMin >= 0 ? s.everyMin : b.everyMin,
    }
  })
}

export function useScenarios() {
  if (!store) {
    const saved = read(KEY)
    const rules = ref<Rule[]>(withSaved(Array.isArray(saved) ? saved : rulesFromPrefs({ ...OLD_DEFAULTS, ...(read(OLD) as Partial<OldPrefs> | null) })))
    // Before stations had a list the times were not per station: dropped, at worst one notification comes again.
    const fired = read(FIRED) as PerStation | null
    const firedAt = ref<PerStation>(fired && Object.values(fired).every((v) => v && typeof v === 'object') ? fired : {})
    // A scope of its own: called first from a page, the watchers must outlive that page.
    effectScope(true).run(() => {
      // immediate: the migration is saved once. Nothing stored: the defaults stay unsaved until changed, so a device that
      // never touched them does not send them to the account over another device's rules.
      const stored = saved !== null || read(OLD) !== null
      watch(rules, (v) => localStorage.setItem(KEY, JSON.stringify(v)), { deep: true, immediate: stored })
      watch(firedAt, (v) => localStorage.setItem(FIRED, JSON.stringify(v)), { deep: true })
    })
    // Changed in another window of the site: taken over here too, as only one of them sends (see sends()).
    globalThis.addEventListener?.('storage', (e) => {
      if (e.key !== KEY || !e.newValue) return
      try {
        const v = JSON.parse(e.newValue)
        if (Array.isArray(v)) rules.value = withSaved(v)
      } catch {
        // not readable: the rules here stay
      }
    })
    store = { rules, firedAt, since: ref<PerStation>({}) } // since: for this page only, not stored
  }
  return store
}

const live = new WeakMap<Station, LiveGrid>() // per station, fed by watchScenarios
const idle = new WeakMap<Station, number | null>() // since when its sockets take next to nothing, likewise

export function ctxOf(st: Station, nowMs: number): Ctx {
  const since = gridSince(st.history.value, nowMs, live.get(st) ?? null)
  return {
    now: nowMs, status: st.status.value, settings: st.settings.value, state: st.state.value, lastUpdate: st.lastUpdate.value,
    gridOffSince: since.off, gridOnSince: since.on, returnAt: returnMoment(nowMs),
    queue: useSchedule().queue.value, nextOutage: nextOutage(useSchedule().days.value, nowMs), planned: plannedAt(useSchedule().days.value, since.off ?? nowMs),
    acOutW: st.status.value ? (st.driver.acOutW?.(st.status.value) ?? null) : null, socketsIdleSince: idle.get(st) ?? null,
  }
}

/** The browser's notification permission, shared by the pages that ask for it. */
export const permission = ref<NotificationPermission | 'unsupported'>('Notification' in globalThis ? Notification.permission : 'unsupported')
export async function askPermission() {
  if ('Notification' in globalThis) permission.value = await Notification.requestPermission()
}

export async function notify(title: string, body: string, tag: string) {
  if (!('Notification' in globalThis) || Notification.permission !== 'granted') return
  // renotify: the newest of a rule replaces the last one, and without it the browser replaces it silently.
  const options = { body, tag, renotify: true, icon: `${import.meta.env.BASE_URL}pwa-192x192.png` }
  // Android Chrome only shows notifications through the service worker.
  const reg = await navigator.serviceWorker?.getRegistration()
  if (reg) await reg.showNotification(title, options)
  else new Notification(title, options)
}

/**
 * Sends the rule's notification, titled with the station's name; one per station and rule, the newest replacing the last.
 * The same goes to Telegram when it is set up.
 */
export function runActions(r: Rule, title: string, station: string, s: Reading | null = null, last: Outage | null = null, x: Ctx | null = null) {
  const body = messageOf(r.when[0], s, last, x)
  return Promise.all([notify(title, body, `${station}:${r.id}`).catch(() => {}), sendTelegram(`${title}
${body}`).catch(() => {})])
}

// Two windows of the site (the app and a tab) can both read the station: only the one holding the lock sends, or every
// message would come twice. The lock passes on when that window closes; a browser without locks sends from each.
let sender: boolean | null = null
function sends(): boolean {
  if (sender === null) {
    const locks = globalThis.navigator?.locks
    sender = !locks
    void locks?.request('smd-send', () => {
      sender = true
      return new Promise<never>(() => {}) // held while the window is open
    })
  }
  return sender
}

/** Checks the rules on every station update and every half minute (time-based conditions). */
export function watchScenarios(st: Station) {
  const { rules, firedAt, since } = useScenarios()
  sends() // ask for the lock now: it is given a moment later
  let was: Record<string, boolean> = {}
  // A rule whose conditions were edited starts afresh: it fires on the next change, not at once. The others keep their state.
  const conds = (rs: Rule[]) => Object.fromEntries(rs.map((r) => [r.id, JSON.stringify(r.when)]))
  let seen = conds(rules.value)
  watch(
    rules,
    (v) => {
      const now = conds(v)
      for (const id of Object.keys(was)) if (now[id] !== seen[id]) delete was[id]
      seen = now
    },
    { deep: true },
  )
  const step = () => {
    const id = st.id.value // a new station has none until it is connected
    // Only where the station is on Bluetooth: a device that sees it through the cloud would send every message twice.
    if (!st.status.value || !id || st.source.value !== 'ble') return
    const now = Date.now() // one moment for firing and "since": a later look would make a fresh firing seem older
    const x = ctxOf(st, now)
    const r = stepRules(rules.value, was, firedAt.value[id] ?? {}, x)
    was = r.was
    since.value = { ...since.value, [id]: sinceOf(since.value[id] ?? {}, was, now) }
    if (!r.fired.length) return
    firedAt.value = { ...firedAt.value, [id]: r.firedAt }
    const last = lastOutage(st.history.value, x, st.driver.capacityWh) // only when something fired: a week of minutes to walk
    // The other window keeps the same state, only does not send: it takes over in step when this one closes.
    if (sends()) for (const f of r.fired) void runActions(f.rule, stationName(st.deviceName.value, st.driver.model), id, st.status.value, last, x)
  }
  watch(st.status, (s) => {
    if (s) {
      live.set(st, trackGrid(live.get(st) ?? null, s.gridHz > 0, Date.now()))
      idle.set(st, trackIdle(idle.get(st) ?? null, st.driver.acOutW?.(s) ?? null, Date.now()))
    }
    step()
  })
  const timer = setInterval(step, 30_000)
  onScopeDispose(() => clearInterval(timer)) // a station removed from the list stops checking
}
