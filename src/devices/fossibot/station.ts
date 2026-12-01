import { effectScope, ref, shallowRef } from 'vue'
import { bluetoothSupport, createWebBluetoothTransport, type Support, type Transport } from './ble'
import { rememberStation } from './name'
import { watchScenarios } from './scenarios'
import { createDemoTransport, demoHistory } from './demo'
import { addSample, smoothed, type EtaSample } from './eta'
import { MinuteAggregator, loadHistory, mergePoints, saveHistory, saveRaw, trimHistory, type Point } from './history'
import { FrameAssembler, decodeSettings, decodeStatus, type Settings, type Status } from './protocol'
import { addWear, loadWear, saveWear, type Wear } from './wear'

export type ConnState = 'unsupported' | 'idle' | 'connecting' | 'connected' | 'reconnecting'

const RETRY_MS = [1000, 2000, 4000, 8000, 16000, 30000]
const MAX_MISSED = 4 // requests in a row without any answer = link lost

/** Ukrainian explanation of a failed first connect; null when the user just closed the picker. */
export function explainConnectError(e: unknown): string | null {
  const name = (e as Error)?.name ?? ''
  const msg = (e as Error)?.message || String(e)
  if (name === 'NotFoundError' && /cancel/i.test(msg)) return null // the picker was closed
  if (/adapter/i.test(msg)) return 'На цьому пристрої немає Bluetooth або його вимкнено.'
  if (name === 'SecurityError' || /permission|denied|disabled|blocked/i.test(msg))
    return 'Браузеру не дозволено Bluetooth — увімкніть дозвіл у налаштуваннях сайту або телефону.'
  if (name === 'NetworkError' || /gatt|connect|тайм-аут/i.test(msg))
    return 'Станція не відповіла. Закрийте BrightEMS, підійдіть ближче й спробуйте ще раз.'
  return `Не вдалося підключитися: ${msg}`
}

export function createStation(
  t: Transport,
  // persist: false keeps history in memory only (the demo must not mix into the real stored day).
  o: { pollMs?: number; settingsMs?: number; support?: () => Support; persist?: boolean } = {},
) {
  const { pollMs = 3000, settingsMs = 60_000, persist = true } = o
  const settingsEvery = Math.max(2, Math.round(settingsMs / pollMs))
  const support = (o.support ?? bluetoothSupport)()

  const state = ref<ConnState>(support === 'ok' ? 'idle' : 'unsupported')
  const deviceName = ref<string | null>(null)
  const status = shallowRef<Status | null>(null)
  const settings = shallowRef<Settings | null>(null)
  const lastUpdate = ref<number | null>(null)
  const lastError = ref<string | null>(null)
  const history = shallowRef<Point[]>([])
  const wear = shallowRef<Wear | null>(null) // battery cycles, kept past the week of history
  // Last steps of connecting and receiving, shown on screen: the only way to see what
  // happens on a phone with no developer console.
  const log = shallowRef<string[]>([])
  function note(line: string) {
    const time = new Date().toLocaleTimeString('uk-UA')
    log.value = [...log.value.slice(-39), `${time} ${line}`]
  }
  t.onLog?.(note)

  const minutes = new MinuteAggregator()
  // Saving waits for loading, or the first new minute would overwrite the stored day.
  const loaded = persist
    ? loadHistory().then((saved) => {
        history.value = trimHistory(mergePoints(saved, history.value), Date.now())
        // The stored count goes on from the minutes it has not seen; on the first visit it starts from the stored week.
        wear.value = history.value.reduce<Wear | null>(addWear, loadWear())
        saveWear(wear.value)
      })
    : null

  let savedSettings = '' // the settings registers last saved with the raw ones

  function record(s: Status) {
    const now = Date.now()
    const p = minutes.add(s, now)
    if (!p) return
    // Raw registers too, every minute while connected, by themselves: the user need not remember to record them.
    const c = settings.value?.raw
    const changed = !!c && c.join() !== savedSettings
    if (changed) savedSettings = c.join()
    if (persist) void saveRaw({ t: now, s: s.raw, ...(changed && { c }) })
    history.value = trimHistory([...history.value, p], now)
    void loaded?.then(() => saveHistory(history.value))
    void (loaded ?? Promise.resolve()).then(() => {
      wear.value = addWear(wear.value, p)
      if (persist) saveWear(wear.value)
    })
  }

  let asm = new FrameAssembler()
  let eta: EtaSample[] = []
  const rejected = ref(0)
  const crcIgnored = ref(false)
  const bytesIn = ref(0)
  let pollTimer: ReturnType<typeof setInterval> | undefined
  let retryTimer: ReturnType<typeof setTimeout> | undefined
  let attempt = 0
  let tick = 0
  let missed = 0

  t.onData((chunk) => {
    bytesIn.value += chunk.length
    const crcWasIgnored = asm.crcIgnored
    const frames = asm.push(chunk)
    if (asm.crcIgnored && !crcWasIgnored) {
      crcIgnored.value = true
      note('Контрольна сума не збігається тричі поспіль — приймаю дані без неї')
    }
    if (asm.rejected > rejected.value) note(`Відкинуто кадр (${asm.rejected})`)
    for (const f of frames) {
      if (f.fn === 0x04) {
        const s = decodeStatus(f.regs)
        const now = Date.now()
        eta = addSample(eta, s, now)
        const e = smoothed(eta, now)
        // Every page reads the smoothed times; the station's own readings stay in s.raw.
        status.value = { ...s, minutesLeft: e.left, minutesToFull: e.full }
        record(status.value)
      } else settings.value = decodeSettings(f.regs)
      missed = 0
      lastUpdate.value = Date.now()
    }
    rejected.value = asm.rejected
  })
  t.onDisconnect(() => {
    if (state.value === 'connected') lost()
  })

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
    asm = new FrameAssembler()
    tick = 0
    missed = 0
    poll()
    pollTimer = setInterval(poll, pollMs)
  }

  function stopTimers() {
    clearInterval(pollTimer)
    clearTimeout(retryTimer)
  }

  function lost() {
    stopTimers()
    state.value = 'reconnecting'
    note(missed >= MAX_MISSED ? `Зв’язок втрачено: ${MAX_MISSED} запити без відповіді` : 'Зв’язок втрачено')
    attempt = 0
    scheduleRetry()
  }

  function scheduleRetry() {
    const wait = RETRY_MS[Math.min(attempt, RETRY_MS.length - 1)]
    retryTimer = setTimeout(async () => {
      try {
        await t.reconnect()
        if (state.value !== 'reconnecting') return
        state.value = 'connected'
        startPolling()
      } catch (e) {
        if (state.value !== 'reconnecting') return
        note(`Перепідключення не вдалося: ${(e as Error)?.message || e}`)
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
      deviceName.value = await t.connect(showAll)
      if (persist) rememberStation(deviceName.value) // not the demo's
      state.value = 'connected'
      startPolling()
    } catch (e) {
      state.value = 'idle'
      lastError.value = explainConnectError(e)
    }
  }

  function disconnect() {
    stopTimers()
    state.value = 'idle'
    t.disconnect()
  }

  return { state, deviceName, status, settings, lastUpdate, lastError, rejected, crcIgnored, bytesIn, log, history, wear, support, connect, disconnect }
}

export type Station = ReturnType<typeof createStation>

let station: Station | undefined

/** The app-wide station, connected over Web Bluetooth. */
export function useStation(): Station {
  if (!station) {
    const demo = import.meta.env.DEV && new URLSearchParams(location.search).has('demo')
    // A scope of its own: whichever page asks first, the station and its watchers outlive that page.
    station = effectScope(true).run(() => {
      const st = demo
        ? createStation(createDemoTransport(), { support: () => 'ok', persist: false })
        : createStation(createWebBluetoothTransport())
      watchScenarios(st)
      return st
    })!
    if (demo) {
      station.history.value = demoHistory(Date.now())
      station.wear.value = station.history.value.reduce<Wear | null>(addWear, null)
      station.connect()
    }
  }
  return station
}
