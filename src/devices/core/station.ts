import { computed, ref, shallowRef, watch } from 'vue'
import type { AnySettings, AnyStatus } from '../drivers'
import { pushLive, pushPoint, type Live } from './cloud/cloud'
import type { Driver, Support, Transport } from './driver'
import { addSample, smoothed, type EtaSample } from './eta'
import { MinuteAggregator, loadHistory, mergePoints, saveHistory, saveRaw, trimHistory, type Point } from './history'
import type { Reading, StationSettings } from './types'
import { addWear, loadWear, saveWear, type Wear } from './wear'
import { locale } from '../../i18n/lang'
import { tr } from '../../i18n/tr'

export type ConnState = 'unsupported' | 'idle' | 'connecting' | 'connected' | 'reconnecting'

const RETRY_MS = [1000, 2000, 4000, 8000, 16000, 30000]
const MAX_MISSED = 4 // requests in a row without any answer = link lost
// Sharing the link: the station takes one Bluetooth connection at a time, so for BrightEMS to get in the site
// connects for each reading and lets go between them — one reading a minute, settings every fifth.
const SHARE_MS = 60_000
const SHARE_SETTINGS_EVERY = 5
const ANSWER_MS = 8000
// A station often refuses a connect or a reading at the first go: tried again 3 s later, up to 3 times, a new try only
// in the minute's first 30 s — the tries end before the next reading is due.
const SHARE_TRIES = 3
const SHARE_RETRY_MS = 3000
const SHARE_LAST_TRY_MS = 30_000
const CLOUD_LIVE_MS = 3 * 60_000 // a reading from the cloud this old still counts as the station now
const shareKey = (id: string) => `smd-share-link:${id}`
// The name is not the station: every F2400 calls itself «POWER-0084», and a neighbour's shows up in the browser's list too.
// So this browser keeps the id of the device the user said is theirs, and connects by itself only to that one.
export const deviceKey = (id: string) => `smd-ble-id:${id}`
function readDevice(id: string | null): string | null {
  try {
    return id ? localStorage.getItem(deviceKey(id)) : null
  } catch {
    return null
  }
}

// And the MAC each station advertises, once the user said it is theirs: the same on every device of the account, so a
// phone that never asked knows the station from the neighbour's at once. By station name, in one record.
const MACS = 'smd-station-macs'
function readMacs(): Record<string, string> {
  try {
    const v = JSON.parse(localStorage.getItem(MACS) ?? 'null')
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {}
  } catch {
    return {}
  }
}
function keep(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    // asked again next time
  }
}
function keepMac(id: string, mac: string | null) {
  const { [id]: _, ...rest } = readMacs()
  keep(MACS, JSON.stringify(mac ? { ...rest, [id]: mac } : rest))
}
const tail = (mac: string) => mac.slice(-8)

/** «Це ваша станція?» after the picker, for a device not confirmed on this browser. One at a time: there is one picker. */
export const asking = shallowRef<{ name: string; soc: number; inW: number; outW: number; other: boolean; answer(mine: boolean): void } | null>(null)
function readShare(id: string | null): boolean {
  try {
    return !!id && localStorage.getItem(shareKey(id)) === '1'
  } catch {
    return false
  }
}

/** Ukrainian explanation of a failed first connect; null when the user just closed the picker. */
export function explainConnectError(e: unknown): string | null {
  const name = (e as Error)?.name ?? ''
  const msg = (e as Error)?.message || String(e)
  if (name === 'NotFoundError' && /cancel/i.test(msg)) return null // the picker was closed
  if (/adapter/i.test(msg)) return tr`На цьому пристрої немає Bluetooth або його вимкнено.`
  if (name === 'SecurityError' || /permission|denied|disabled|blocked/i.test(msg))
    return tr`Браузеру не дозволено Bluetooth — увімкніть дозвіл у налаштуваннях сайту або телефону.`
  if (name === 'NetworkError' || name === 'TimeoutError' || /gatt|connect/i.test(msg))
    return tr`Станція не відповіла. Закрийте застосунок станції, підійдіть ближче й спробуйте ще раз.`
  return tr`Не вдалося підключитися: ${msg}`
}

export function createStation<S extends Reading, C extends StationSettings>(
  driver: Driver<S, C>,
  t: Transport,
  o: {
    pollMs?: number
    settingsMs?: number
    support?: () => Support
    /** false keeps everything in memory only (the demo must not mix into the real stored days). */
    persist?: boolean
    /** The station's Bluetooth name; none for a new station, which takes the name of the first device it connects to. */
    id?: string | null
    /** Take the data stored before stations had names (the first station). */
    adopt?: boolean
    /** Asked before a new station takes a name: an error text refuses it (say, a station already in the list). */
    bind?: (ble: string) => string | null
  } = {},
) {
  const { pollMs = 3000, settingsMs = 60_000, persist = true, adopt = false } = o
  const settingsEvery = Math.max(2, Math.round(settingsMs / pollMs))
  const support = (o.support ?? driver.support)()

  const state = ref<ConnState>(support === 'ok' ? 'idle' : 'unsupported')
  const id = ref<string | null>(o.id ?? null)
  const deviceName = ref<string | null>(id.value)
  const mac = ref<string | null>(id.value ? (readMacs()[id.value] ?? null) : null)
  const status = shallowRef<S | null>(null)
  const settings = shallowRef<C | null>(null)
  const lastUpdate = ref<number | null>(null)
  const lastError = ref<string | null>(null)
  const waiting = ref(false) // resuming: the remembered station, off or away, is waited for
  const remembers = ref<boolean | null>(null) // whether the browser keeps allowed devices; null: not asked yet
  const history = shallowRef<Point[]>([])
  // Every reading of the last hour, for the 15-minute and 1-hour charts; in memory only, the stored history is a minute a point.
  const recent = shallowRef<Point[]>([])
  const wear = shallowRef<Wear | null>(null) // battery cycles, kept past the week of history
  // Where the readings come from: Bluetooth here, or the cloud (another device of the account has it on Bluetooth).
  const source = ref<'ble' | 'cloud' | null>(null)
  const cloudFresh = ref(false)
  let freshTimer: ReturnType<typeof setTimeout> | undefined
  /** The readings are the station now: on Bluetooth here, or from the cloud under 3 min old. */
  const live = computed(() => state.value === 'connected' || (source.value === 'cloud' && cloudFresh.value))
  // Last steps of connecting and receiving, shown on screen: the only way to see what
  // happens on a phone with no developer console.
  const log = shallowRef<string[]>([])
  function note(line: string) {
    const time = new Date().toLocaleTimeString(locale)
    log.value = [...log.value.slice(-39), `${time} ${line}`]
  }
  t.onLog?.(note)

  const minutes = new MinuteAggregator()
  // Saving waits for loading, or the first new minute would overwrite the stored day.
  let loaded: Promise<void> | null = null
  function load(key: string) {
    if (!persist) return
    loaded = loadHistory(key, adopt).then((saved) => {
      history.value = trimHistory(mergePoints(saved, history.value), Date.now())
      // The stored count goes on from the minutes it has not seen; on the first visit it starts from the stored week.
      wear.value = history.value.reduce<Wear | null>(addWear, loadWear(key, adopt))
      saveWear(key, wear.value)
    })
  }
  if (id.value) load(id.value)

  let savedSettings = '' // the settings registers last saved with the raw ones

  function record(s: S) {
    const now = Date.now()
    const p = minutes.add(s, now)
    if (!p) return
    // Raw registers too, every minute while connected, by themselves: the user need not remember to record them.
    const c = settings.value?.raw
    const changed = !!c && c.join() !== savedSettings
    if (changed) savedSettings = c.join()
    const key = id.value
    if (persist && key) {
      void saveRaw(key, { t: now, s: s.raw, ...(changed && { c }) })
      pushPoint(key, p) // to the account with the next batch, when signed in
      pushLive(key, { t: now, s: s.raw, c: c ?? null, p }) // and at once to the devices watching it
    }
    // A minute finished only when the link came back can be older than the cloud's minutes fed meanwhile: put in its place.
    const last = history.value.at(-1)
    history.value = trimHistory(last && p.t <= last.t ? mergePoints(history.value, [p]) : [...history.value, p], now)
    if (key) void loaded?.then(() => saveHistory(key, history.value))
    void (loaded ?? Promise.resolve()).then(() => {
      wear.value = addWear(wear.value, p)
      if (persist && key) saveWear(key, wear.value)
    })
  }

  let parser = driver.parser()
  let eta: EtaSample[] = []
  const floor = () => settings.value?.dischargeLimit ?? 10

  /**
   * The station's live document from the cloud, when Bluetooth here is not in use: shown as if read here, its minute kept
   * in this browser's history — and sent nowhere, the device that has the station on Bluetooth does that.
   */
  function feed(l: Live) {
    if ((state.value !== 'idle' && state.value !== 'unsupported') || !driver.decode) return
    if (lastUpdate.value !== null && l.t <= lastUpdate.value) return
    const { status: s, settings: c } = driver.decode(l.s, l.c)
    eta = addSample(eta, s, l.t)
    const e = smoothed(eta, l.t)
    if (c) settings.value = c
    status.value = { ...s, minutesLeft: e.left, minutesToFull: e.full, outSmoothed: e.out, floor: floor() }
    lastUpdate.value = l.t
    source.value = 'cloud'
    const left = l.t + CLOUD_LIVE_MS - Date.now()
    cloudFresh.value = left > 0
    clearTimeout(freshTimer)
    if (left > 0) freshTimer = setTimeout(() => (cloudFresh.value = false), left)
    const point = { t: l.t, soc: s.soc, inW: s.inTotal, outW: s.outTotal, grid: s.gridHz > 0 || s.acIn > 0 }
    recent.value = [...recent.value.filter((p) => p.t >= l.t - 3600_000), point]
    const last = history.value.at(-1)
    const key = id.value
    if (last && l.p.t <= last.t) return
    history.value = trimHistory([...history.value, l.p], Date.now())
    if (persist && key) void loaded?.then(() => saveHistory(key, history.value))
  }
  const rejected = ref(0)
  const crcIgnored = ref(false)
  const bytesIn = ref(0)
  let pollTimer: ReturnType<typeof setInterval> | undefined
  let retryTimer: ReturnType<typeof setTimeout> | undefined
  let attempt = 0
  let tick = 0
  let missed = 0
  let cycleTimer: ReturnType<typeof setTimeout> | undefined
  let cycles = 0
  let reading = false // a minute's tries still going: the next minute skips its reading
  let answered: ((kind: 'status' | 'settings') => void) | null = null
  let checking = false
  let checked: S | null = null

  t.onData((chunk) => {
    bytesIn.value += chunk.length
    const crcWasIgnored = parser.crcIgnored
    const readings = parser.push(chunk)
    if (parser.crcIgnored && !crcWasIgnored) {
      crcIgnored.value = true
      note(tr`Контрольна сума не збігається тричі поспіль — приймаю дані без неї`)
    }
    if (parser.rejected > rejected.value) note(tr`Відкинуто кадр (${parser.rejected})`)
    for (const r of readings) {
      if (checking) {
        if ('status' in r) checked = r.status // shown in the question; nothing is recorded before the answer
        answered?.('status' in r ? 'status' : 'settings')
        continue
      }
      if ('status' in r) {
        const s = r.status
        const now = Date.now()
        eta = addSample(eta, s, now)
        const e = smoothed(eta, now)
        // Every page reads the smoothed times; the station's own readings stay in s.raw.
        status.value = { ...s, minutesLeft: e.left, minutesToFull: e.full, outSmoothed: e.out, floor: floor() }
        record(status.value)
        const live = { t: now, soc: s.soc, inW: s.inTotal, outW: s.outTotal, grid: s.gridHz > 0 || s.acIn > 0 }
        recent.value = [...recent.value.filter((p) => p.t >= now - 3600_000), live]
      } else settings.value = r.settings
      missed = 0
      lastUpdate.value = Date.now()
      answered?.('status' in r ? 'status' : 'settings')
    }
    rejected.value = parser.rejected
  })
  t.onDisconnect(() => {
    if (state.value === 'connected' && !share.value) lost() // sharing: the link is let go on purpose, readings tell a dead one
  })

  const share = ref(readShare(id.value))
  function saveShare() {
    try {
      if (persist && id.value) localStorage.setItem(shareKey(id.value), share.value ? '1' : '')
    } catch {
      // not kept, but it still applies now
    }
  }
  watch(share, (on) => {
    saveShare()
    if (state.value !== 'connected' && state.value !== 'reconnecting') return
    stopTimers()
    if (on) void readCycle(state.value === 'connected')
    else {
      state.value = 'reconnecting' // connect again and hold the link
      attempt = 0
      scheduleRetry()
    }
  })

  /** Asks for one reading and waits for its answer. */
  function ask(kind: 'status' | 'settings'): Promise<boolean> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => finish(false), ANSWER_MS)
      const finish = (ok: boolean) => {
        clearTimeout(timer)
        answered = null
        resolve(ok)
      }
      answered = (k) => k === kind && finish(true)
      t.read(kind).catch(() => {}) // a dead link shows up as no answer
    })
  }

  // One reading a minute at a steady pace: connect (the first one follows the picker's), read, let go.
  async function readCycle(linkUp = false) {
    cycleTimer = setTimeout(() => void readCycle(), SHARE_MS)
    if (reading) return
    reading = true
    const start = Date.now()
    const stopped = () => state.value === 'idle' || !share.value // disconnected or sharing turned off meanwhile
    try {
      for (let attempt = 1; ; attempt++) {
        try {
          if (!linkUp || attempt > 1) await t.reconnect()
          parser = driver.parser()
          const ok = (await ask('status')) && (cycles++ % SHARE_SETTINGS_EVERY !== 0 || (await ask('settings')))
          if (!ok) throw new Error(tr`станція не відповіла`)
          if (state.value === 'reconnecting') state.value = 'connected'
          return
        } catch (e) {
          if (stopped()) return
          const why = (e as Error)?.message || e
          if (attempt >= SHARE_TRIES || Date.now() - start > SHARE_LAST_TRY_MS) {
            state.value = 'reconnecting'
            note(tr`Читання не вдалося (${why}) — можливо, станцію зайняв BrightEMS. Наступна спроба за хвилину`)
            return
          }
          note(tr`Спроба ${attempt} не вдалася (${why}), ще раз за ${SHARE_RETRY_MS / 1000} с`)
          t.disconnect()
          await new Promise((r) => setTimeout(r, SHARE_RETRY_MS))
          if (stopped()) return
        }
      }
    } finally {
      reading = false
      if (share.value && state.value !== 'idle') t.disconnect()
    }
  }

  // Loss is counted in unanswered requests, not seconds: a background tab whose
  // timers the browser wakes once a minute must not look like a dead station.
  // One request per tick, so a settings read never lands on top of a status read.
  function poll() {
    if (missed >= MAX_MISSED) return lost()
    missed++
    const kind = tick % settingsEvery === 1 ? 'settings' : 'status'
    tick++
    t.read(kind).catch(() => {}) // a dead link shows up as missed answers
  }

  function startPolling() {
    stopTimers()
    parser = driver.parser()
    tick = 0
    missed = 0
    poll()
    pollTimer = setInterval(poll, pollMs)
  }

  function stopTimers() {
    clearInterval(pollTimer)
    clearTimeout(retryTimer)
    clearTimeout(cycleTimer)
  }

  function lost() {
    stopTimers()
    state.value = 'reconnecting'
    note(missed >= MAX_MISSED ? tr`Зв’язок втрачено: ${MAX_MISSED} запити без відповіді` : tr`Зв’язок втрачено`)
    attempt = 0
    scheduleRetry()
  }

  function scheduleRetry() {
    const wait = RETRY_MS[Math.min(attempt, RETRY_MS.length - 1)]
    retryTimer = setTimeout(async () => {
      try {
        await t.reconnect()
        if (state.value !== 'reconnecting' || share.value) return
        state.value = 'connected'
        startPolling()
      } catch (e) {
        if (state.value !== 'reconnecting') return
        note(tr`Перепідключення не вдалося: ${(e as Error)?.message || e}`)
        attempt++
        scheduleRetry()
      }
    }, wait)
  }

  async function connect(showAll = false) {
    if (state.value !== 'idle') return
    state.value = 'connecting'
    lastError.value = null
    try {
      const ble = await t.connect(showAll)
      // One station, one record: another device picked in the browser's list is refused, not mixed in.
      const refused =
        id.value === null ? (o.bind?.(ble) ?? null) : ble === id.value ? null : tr`Це станція ${ble}, а не ${id.value}. Щоб читати її, додайте її як нову станцію на головній.`
      if (refused) return refuse(refused)
      const device = t.deviceId?.() ?? null
      const heard = t.mac?.() ?? null
      const known = readMacs()[id.value ?? ble] ?? null // read now: another device may have set it meanwhile
      if (heard && known && heard !== known)
        return refuse(tr`Це інша станція ${ble} (MAC …${tail(heard)}), а не ваша (…${tail(known)}). Виберіть у списку іншу.`)
      const kept = readDevice(id.value ?? ble)
      if (device !== null && device !== kept && !(heard && heard === known)) {
        const mine = await isMine(ble, kept !== null)
        if (mine !== true) return refuse(mine === null ? tr`Станція не відповіла. Спробуйте ще раз.` : tr`Добре, це не ваша. Натисніть «Підключити станцію» й виберіть у списку іншу ${ble}.`)
      }
      if (device !== null) keep(deviceKey(ble), device)
      if (heard && !known) keepMac(ble, heard) // said to be theirs, or the device they said so of before
      if (heard) mac.value = heard
      if (id.value === null) {
        id.value = ble
        load(ble)
        saveShare() // chosen before the station had a name to keep it under
      }
      begin(ble)
    } catch (e) {
      state.value = 'idle'
      lastError.value = explainConnectError(e)
    }
  }

  /** Reads the charge, then asks; null: the device did not answer. */
  async function isMine(ble: string, other: boolean): Promise<boolean | null> {
    checking = true
    parser = driver.parser()
    try {
      if (!(await ask('status')) || !checked) return null
      const s = checked
      return await new Promise<boolean>((answer) => (asking.value = { name: ble, soc: s.soc, inW: s.inTotal, outW: s.outTotal, other, answer }))
    } finally {
      checking = false
      checked = null
      asking.value = null
    }
  }

  function begin(ble: string) {
    deviceName.value = ble
    source.value = 'ble'
    state.value = 'connected'
    if (!share.value) return startPolling()
    stopTimers()
    cycles = 0
    void readCycle(true)
  }

  /** On opening the site: the station connected before, with no picker; while it is off or away, waited for. */
  async function resume() {
    if (state.value !== 'idle' || !id.value || !t.resume) return
    waiting.value = true
    try {
      const r = await t.resume(id.value, readDevice(id.value))
      remembers.value = r !== 'unsupported'
      if (r === 'connected' && state.value === 'idle') begin(id.value)
      if (r === 'unknown') lastError.value = tr`Браузер не пам’ятає цю станцію — натисніть «Підключити станцію» і виберіть її ще раз.`
      if (r === 'unbound')
        lastError.value = tr`Натисніть «Підключити станцію» й виберіть свою: у станцій цієї моделі однакове ім’я ${id.value}, тож сайт тепер запам’ятовує саму станцію.`
    } catch (e) {
      const why = tr`Автопідключення не вдалося: ${(e as Error)?.message || e}`
      note(why)
      lastError.value = tr`${why}. Натисніть «Підключити станцію».`
    } finally {
      waiting.value = false
    }
  }

  function refuse(why: string) {
    t.disconnect()
    state.value = 'idle'
    lastError.value = why
  }

  function disconnect() {
    stopTimers()
    state.value = 'idle'
    t.disconnect()
  }

  /** Forgets which device is this station, the MAC for the account and the device here, and lets go: the next connect
   *  asks again and takes the MAC it hears. For another station under the same name, or a station picked by mistake. */
  function unbind() {
    disconnect()
    if (!id.value) return
    keepMac(id.value, null)
    keep(deviceKey(id.value), null)
    mac.value = null
  }

  return { driver, id, share, state, deviceName, mac, unbind, status, settings, lastUpdate, lastError, waiting, remembers, rejected, crcIgnored, bytesIn, log, history, recent, wear, support, source, live, connect, resume, disconnect, feed }
}

export type Station<S extends Reading = AnyStatus, C extends StationSettings = AnySettings> = ReturnType<typeof createStation<S, C>>

