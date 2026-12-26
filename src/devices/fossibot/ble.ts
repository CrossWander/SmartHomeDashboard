// Web Bluetooth link to a FOSSiBOT station: it sends only the two read commands.
import type { Resumed, Support, Transport } from '../core/driver'
import { NOTIFY_UUID, SERVICE_UUID, WRITE_UUID, readCommand } from './protocol'
import { plural, tr } from '../../i18n/tr'

// TypeScript's DOM lib has no Web Bluetooth types; only what we use.
declare global {
  interface BluetoothRemoteGATTCharacteristic extends EventTarget {
    readonly value?: DataView
    writeValue(value: Uint8Array): Promise<void>
    startNotifications(): Promise<BluetoothRemoteGATTCharacteristic>
  }
  interface BluetoothRemoteGATTService {
    getCharacteristic(uuid: string): Promise<BluetoothRemoteGATTCharacteristic>
  }
  interface BluetoothRemoteGATTServer {
    readonly connected: boolean
    connect(): Promise<BluetoothRemoteGATTServer>
    disconnect(): void
    getPrimaryService(uuid: string): Promise<BluetoothRemoteGATTService>
  }
  interface BluetoothDevice extends EventTarget {
    /** The browser's own, one per device and site, the same in later visits. */
    readonly id: string
    readonly name?: string
    readonly gatt?: BluetoothRemoteGATTServer
    /** Chrome with the new permissions backend: fires «advertisementreceived» while the device is on and near. */
    watchAdvertisements?(o: { signal: AbortSignal }): Promise<void>
  }
  interface Navigator {
    bluetooth?: {
      requestDevice(
        o: (
          | { filters: ({ namePrefix: string } | { services: string[] })[]; optionalServices: string[] }
          | { acceptAllDevices: true; optionalServices: string[] }
        ) & { optionalManufacturerData?: number[] },
      ): Promise<BluetoothDevice>
      /** The devices this site was allowed before; Chrome has it only with the new permissions backend (a flag). */
      getDevices?(): Promise<BluetoothDevice[]>
    }
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
// Each GATT step after the link is up: Chrome on Windows can leave one unanswered for good after the station drops the
// link mid-way, and the reads would wait on it forever while the page still says «Підключено».
const STEP_MS = 10_000
// How long a refused reconnect listens for the station on the air before it gives up (the next one tries again).
const HEAR_MS = 20_000
const errText = (e: unknown) => (e as Error)?.message || String(e)
// Known by its name: its words are for the user.
const timedOut = (e: unknown) => (e as Error)?.name === 'TimeoutError'
function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<never>((_, reject) => setTimeout(() => reject(Object.assign(new Error(tr`Тайм-аут ${ms / 1000} с`), { name: 'TimeoutError' })), ms))])
}
// Every F2400 is «POWER-0084», but each advertises its MAC: manufacturer data 0x99, the six bytes, 0. Chrome reads the
// first two as the «company» id, so it is 0x99 with the MAC's first byte; it hands over only the ids asked for, so all 256.
const MAC_IDS = Array.from({ length: 256 }, (_, i) => (i << 8) | 0x99)
const MAC_MS = 3000 // a station advertises several times a second; one not heard by then is not waited for
type Advert = Event & { rssi?: number; manufacturerData?: Map<number, DataView> }
function macOf(ev: Advert | undefined): string | null {
  for (const [id, v] of ev?.manufacturerData ?? []) {
    if ((id & 0xff) !== 0x99 || v.byteLength < 5) continue
    return [id >> 8, ...Array.from({ length: 5 }, (_, i) => v.getUint8(i))].map((x) => x.toString(16).padStart(2, '0').toUpperCase()).join(':')
  }
  return null
}
/** The MAC the device advertises, heard within MAC_MS; null when it is not heard or the browser cannot listen. */
async function hearMac(d: BluetoothDevice): Promise<string | null> {
  if (!d.watchAdvertisements || d.gatt?.connected) return null // a station on a link does not advertise
  const watch = new AbortController()
  let onAdvert: (e: Event) => void = () => {}
  try {
    return await new Promise<string | null>((resolve) => {
      setTimeout(() => resolve(null), MAC_MS)
      onAdvert = (e) => resolve(macOf(e as Advert)) // heard without it: the browser does not hand it over, no use waiting
      d.addEventListener('advertisementreceived', onAdvert)
      d.watchAdvertisements!({ signal: watch.signal }).catch(() => resolve(null))
    })
  } finally {
    watch.abort()
    d.removeEventListener('advertisementreceived', onAdvert)
  }
}
const hex = (b: Uint8Array) => Array.from(b.subarray(0, 8), (x) => x.toString(16).padStart(2, '0')).join(' ')

// Learned from the working dandwhelan app: the station keeps a previous session alive for
// a few seconds and Android Chrome rejects the first gatt.connect() after the picker,
// so connect is retried with growing pauses; service discovery right after connect
// often says "No Services found" and succeeds on a retry.
const CONNECT_WAIT_MS = [2000, 3000, 5000, 5000]

export function bluetoothSupport(): Support {
  if (!globalThis.isSecureContext) return 'insecure'
  return navigator.bluetooth ? 'ok' : 'no-api'
}

export function createWebBluetoothTransport(): Transport {
  let device: BluetoothDevice | undefined
  // The browser gives one device object per station: picked while another station of the list reads it, the link is
  // that station's, and letting go here must not drop it.
  let borrowed = false
  let writer: BluetoothRemoteGATTCharacteristic | undefined
  let notifier: BluetoothRemoteGATTCharacteristic | undefined
  let dataCb: (chunk: Uint8Array) => void = () => {}
  let goneCb: () => void = () => {}
  let queue: Promise<unknown> = Promise.resolve()
  let logCb: (line: string) => void = () => {}
  let firstPacket = true
  let mac: string | null = null // the picked station's, heard before connecting
  let waiting: AbortController | null = null // a resume still waiting for its station, or still connecting it
  // 'pick': the picker opened, and a link the resume already has stays for it; else the resume is dropped whole.
  const cancelWait = (reason?: 'pick') => {
    waiting?.abort(reason)
    waiting = null
  }

  // Stable references so re-adding them on reconnect does not duplicate.
  const onNotify = (e: Event) => {
    const v = (e.target as BluetoothRemoteGATTCharacteristic).value
    if (!v) return
    const bytes = new Uint8Array(v.buffer, v.byteOffset, v.byteLength)
    if (firstPacket) logCb(tr`Перша відповідь: ${bytes.length} байт, початок ${hex(bytes)}`)
    firstPacket = false
    dataCb(bytes)
  }
  const onGone = (e: Event) => e.target === device && goneCb() // not a device picked before and let go
  /** This transport's station from now on: the last one's drops are not heard any more. */
  const take = (d: BluetoothDevice) => {
    if (device !== d) device?.removeEventListener('gattserverdisconnected', onGone)
    device = d
    borrowed = !!d.gatt?.connected
    d.addEventListener('gattserverdisconnected', onGone)
  }

  // A try is the whole way in — the link, the station's service, its answers: the station may drop a link it has just
  // taken («GATT Server is disconnected» while looking for the service), and that is tried again like a refused connect.
  // signal: a resume's; once it is aborted no further try starts, and a link it got is let go (unless for the picker).
  async function open(d: BluetoothDevice, attempts: number, signal?: AbortSignal) {
    for (let attempt = 1; ; attempt++) {
      if (signal?.aborted) throw new Error(tr`скасовано`)
      try {
        const to = d.name ?? tr`пристрою`
        logCb(attempt > 1 ? tr`Підключаюсь до ${to} (спроба ${attempt})…` : tr`Підключаюсь до ${to}…`)
        const server = await withTimeout(d.gatt!.connect(), 15_000)
        await sleep(500)
        let service: BluetoothRemoteGATTService | undefined
        for (let i = 1; !service; i++) {
          try {
            service = await withTimeout(server.getPrimaryService(SERVICE_UUID), STEP_MS)
          } catch (e) {
            if (i >= 3 || !d.gatt?.connected || timedOut(e)) throw e
            logCb(tr`Сервіс станції не знайдено (${errText(e)}), повтор…`)
            await sleep(800)
          }
        }
        writer = await withTimeout(service.getCharacteristic(WRITE_UUID), STEP_MS)
        const notify = (notifier = await withTimeout(service.getCharacteristic(NOTIFY_UUID), STEP_MS))
        notify.addEventListener('characteristicvaluechanged', onNotify)
        await withTimeout(notify.startNotifications(), STEP_MS)
        break
      } catch (e) {
        d.gatt?.disconnect() // drop the half-open try: it frees the station's only Bluetooth slot
        if (attempt >= attempts || timedOut(e)) throw e
        const wait = CONNECT_WAIT_MS[Math.min(attempt, CONNECT_WAIT_MS.length) - 1]
        logCb(tr`Не вдалося: ${errText(e)}. Повтор через ${wait / 1000} с`)
        await sleep(wait)
      }
    }
    if (signal?.aborted && signal.reason !== 'pick') {
      d.gatt?.disconnect()
      throw new Error(tr`скасовано`)
    }
    queue = Promise.resolve() // a write left pending on the old link must not block the new one
    firstPacket = true
    logCb(tr`Підключено, запитую дані`)
  }

  return {
    async connect(showAll = false) {
      cancelWait('pick') // the picker's station, not the awaited one
      const picked = await navigator.bluetooth!.requestDevice({
        ...(showAll
          ? { acceptAllDevices: true as const, optionalServices: [SERVICE_UUID] }
          : { filters: [{ namePrefix: 'POWER' }, { namePrefix: 'FOSSIBOT' }, { services: [SERVICE_UUID] }], optionalServices: [SERVICE_UUID] }),
        optionalManufacturerData: MAC_IDS,
      })
      take(picked)
      mac = await hearMac(picked)
      const named = picked.name ?? tr`пристрій без імені`
      logCb(mac ? tr`Вибрано: ${named}, MAC ${mac}` : tr`Вибрано: ${named} (MAC не почуто)`)
      try {
        await open(picked, 5)
      } catch (e) {
        logCb(tr`Помилка: ${errText(e)}`)
        throw e
      }
      return picked.name ?? 'FOSSiBOT'
    },
    async resume(name, deviceId): Promise<Resumed> {
      const bt = globalThis.navigator?.bluetooth
      if (!bt?.getDevices) return 'unsupported'
      const kept = await bt.getDevices()
      // By the device, not the name: every F2400 is «POWER-0084», and the browser may keep a neighbour's from the list.
      const same = kept.filter((x) => x.name === name).length
      if (!deviceId && same) {
        logCb(
          same > 1
            ? tr`Браузер пам’ятає ${same} ${plural(same, 'станцію|станції|станцій')} ${name}, а котра ваша — ще не сказано: виберіть її у списку`
            : tr`Браузер пам’ятає станцію ${name}, а котра ваша — ще не сказано: виберіть її у списку`,
        )
        return 'unbound'
      }
      const d = kept.find((x) => x.id === deviceId)
      if (!d) {
        logCb(kept.length ? tr`Браузер не пам’ятає станцію ${name} (пам’ятає: ${kept.map((x) => x.name ?? '?').join(', ')})` : tr`Браузер не пам’ятає станцію ${name}`)
        return 'unknown'
      }
      cancelWait()
      const stop = (waiting = new AbortController())
      take(d)
      // On and near: at once.
      try {
        await open(d, 1, stop.signal)
        if (stop.signal.aborted) return 'cancelled'
        waiting = null
        return 'connected'
      } catch (e) {
        if (stop.signal.aborted) return 'cancelled'
        logCb(tr`Одразу не вдалося: ${errText(e)}`)
      }
      // Otherwise when it turns up: switched on, or brought near.
      logCb(tr`Чекаю станцію ${name}: підключусь, щойно вона з’явиться`)
      const watch = new AbortController()
      const heard = await new Promise<'yes' | 'cancelled' | 'failed'>((resolve) => {
        stop.signal.addEventListener('abort', () => (watch.abort(), resolve('cancelled')), { once: true })
        d.addEventListener('advertisementreceived', () => resolve('yes'), { once: true })
        const failed = (why: string) => {
          logCb(tr`Браузер не чекає станцію: ${why}`)
          resolve('failed')
        }
        if (!d.watchAdvertisements) return failed(tr`немає watchAdvertisements`)
        d.watchAdvertisements({ signal: watch.signal }).catch((e) => failed(errText(e)))
      })
      if (heard === 'cancelled') return 'cancelled'
      watch.abort() // stops watching
      try {
        if (heard === 'failed') throw new Error(tr`браузер не стежить за станцією`)
        await open(d, 5, stop.signal)
        return 'connected'
      } catch (e) {
        if (stop.signal.aborted) return 'cancelled'
        throw e
      } finally {
        if (waiting === stop) waiting = null
      }
    },
    async reconnect() {
      const d = device
      if (!d) throw new Error('no device picked yet')
      if (d.gatt?.connected) d.gatt.disconnect()
      try {
        await open(d, 1) // the station's own retry loop paces reconnects
        return
      } catch (e) {
        // Windows Chrome: a device refused once («Connection attempt failed») keeps being refused, minute after minute,
        // until it is heard afresh — the picker's scan is what cleared it. So listen for it, as the picker does.
        // Only a refused connect: a lookup that failed on a link that came up says the station is there.
        if (!d.watchAdvertisements || !/Connection attempt failed|no longer in range/i.test(errText(e))) throw e
        logCb(tr`Не вдалося (${errText(e)}) — слухаю станцію в ефірі…`)
      }
      cancelWait()
      const stop = (waiting = new AbortController()) // letting go meanwhile stops it
      const watch = new AbortController()
      try {
        const rssi = await new Promise<number | null>((resolve, reject) => {
          const timer = setTimeout(() => resolve(null), HEAR_MS)
          stop.signal.addEventListener('abort', () => (clearTimeout(timer), reject(new Error(tr`скасовано`))), { once: true })
          d.addEventListener('advertisementreceived', (ev) => (clearTimeout(timer), resolve((ev as (Event & { rssi?: number }) | undefined)?.rssi ?? NaN)), { once: true })
          d.watchAdvertisements!({ signal: watch.signal }).catch((err) => (clearTimeout(timer), reject(err)))
        })
        if (rssi === null) throw new Error(tr`станцію не чути ${HEAR_MS / 1000} с`)
        logCb(Number.isFinite(rssi) ? tr`Чую станцію (сигнал ${rssi} dBm), підключаюсь` : tr`Чую станцію, підключаюсь`)
        watch.abort()
        await open(d, 1, stop.signal)
      } finally {
        watch.abort()
        if (waiting === stop) waiting = null
      }
    },
    deviceId: () => device?.id ?? null,
    mac: () => mac,
    read(kind) {
      // GATT allows one operation at a time, so writes are chained.
      const p = queue.then(() => writer!.writeValue(readCommand(kind)))
      queue = p.catch(() => {})
      return p
    },
    onData(cb) {
      dataCb = cb
    },
    onDisconnect(cb) {
      goneCb = cb
    },
    disconnect() {
      cancelWait()
      notifier?.removeEventListener('characteristicvaluechanged', onNotify) // a borrowed link keeps notifying its station
      if (!borrowed) device?.gatt?.disconnect()
    },
    onLog(cb) {
      logCb = cb
    },
  }
}
