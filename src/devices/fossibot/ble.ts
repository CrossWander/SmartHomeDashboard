// Web Bluetooth link to the station. The Transport interface can only ask for
// the two read commands — it never accepts arbitrary bytes.
import { NOTIFY_UUID, SERVICE_UUID, WRITE_UUID, readCommand } from './protocol'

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
    readonly name?: string
    readonly gatt?: BluetoothRemoteGATTServer
  }
  interface Navigator {
    bluetooth?: {
      requestDevice(
        o:
          | { filters: ({ namePrefix: string } | { services: string[] })[]; optionalServices: string[] }
          | { acceptAllDevices: true; optionalServices: string[] },
      ): Promise<BluetoothDevice>
    }
  }
}

export type Support = 'ok' | 'no-api' | 'insecure'

export interface Transport {
  /** Shows the browser's device picker and connects; resolves with the device name.
   *  showAll lists every nearby device, for a station whose name the filter misses. */
  connect(showAll?: boolean): Promise<string>
  /** Connects again to the device picked earlier, without a picker. */
  reconnect(): Promise<void>
  read(kind: 'status' | 'settings'): Promise<void>
  onData(cb: (chunk: Uint8Array) => void): void
  onDisconnect(cb: () => void): void
  disconnect(): void
  /** Human-readable connection steps, for the on-screen log. */
  onLog?(cb: (line: string) => void): void
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const errText = (e: unknown) => (e as Error)?.message || String(e)
function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`Тайм-аут ${ms / 1000} с`)), ms))])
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
  let writer: BluetoothRemoteGATTCharacteristic | undefined
  let dataCb: (chunk: Uint8Array) => void = () => {}
  let goneCb: () => void = () => {}
  let queue: Promise<unknown> = Promise.resolve()
  let logCb: (line: string) => void = () => {}
  let firstPacket = true

  // Stable references so re-adding them on reconnect does not duplicate.
  const onNotify = (e: Event) => {
    const v = (e.target as BluetoothRemoteGATTCharacteristic).value
    if (!v) return
    const bytes = new Uint8Array(v.buffer, v.byteOffset, v.byteLength)
    if (firstPacket) logCb(`Перша відповідь: ${bytes.length} байт, початок ${hex(bytes)}`)
    firstPacket = false
    dataCb(bytes)
  }
  const onGone = () => goneCb()

  async function open(d: BluetoothDevice, attempts: number) {
    let server: BluetoothRemoteGATTServer | undefined
    for (let attempt = 1; !server; attempt++) {
      try {
        logCb(`Підключаюсь до ${d.name ?? 'пристрою'}${attempt > 1 ? ` (спроба ${attempt})` : ''}…`)
        server = await withTimeout(d.gatt!.connect(), 15_000)
      } catch (e) {
        d.gatt?.disconnect() // drop the half-open attempt before the next one
        if (attempt >= attempts || /Тайм-аут/.test(errText(e))) throw e
        const wait = CONNECT_WAIT_MS[Math.min(attempt, CONNECT_WAIT_MS.length) - 1]
        logCb(`Не вдалося: ${errText(e)}. Повтор через ${wait / 1000} с`)
        await sleep(wait)
      }
    }
    try {
      await sleep(500)
      let service: BluetoothRemoteGATTService | undefined
      for (let attempt = 1; !service; attempt++) {
        try {
          service = await server.getPrimaryService(SERVICE_UUID)
        } catch (e) {
          if (attempt >= 3 || !d.gatt?.connected) throw e
          logCb(`Сервіс станції не знайдено (${errText(e)}), повтор…`)
          await sleep(800)
        }
      }
      writer = await service.getCharacteristic(WRITE_UUID)
      const notify = await service.getCharacteristic(NOTIFY_UUID)
      notify.addEventListener('characteristicvaluechanged', onNotify)
      await notify.startNotifications()
    } catch (e) {
      d.gatt?.disconnect() // free the station's only Bluetooth slot (BrightEMS), on connect and reconnect alike
      throw e
    }
    queue = Promise.resolve() // a write left pending on the old link must not block the new one
    firstPacket = true
    logCb('Підключено, запитую дані')
  }

  return {
    async connect(showAll = false) {
      device = await navigator.bluetooth!.requestDevice(
        showAll
          ? { acceptAllDevices: true, optionalServices: [SERVICE_UUID] }
          : {
              filters: [{ namePrefix: 'POWER' }, { namePrefix: 'FOSSIBOT' }, { services: [SERVICE_UUID] }],
              optionalServices: [SERVICE_UUID],
            },
      )
      logCb(`Вибрано: ${device.name ?? 'пристрій без імені'}`)
      device.addEventListener('gattserverdisconnected', onGone)
      try {
        await open(device, 5)
      } catch (e) {
        logCb(`Помилка: ${errText(e)}`)
        throw e
      }
      return device.name ?? 'FOSSiBOT'
    },
    async reconnect() {
      if (!device) throw new Error('no device picked yet')
      if (device.gatt?.connected) device.gatt.disconnect()
      await open(device, 1) // the station's own retry loop paces reconnects
    },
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
      device?.gatt?.disconnect()
    },
    onLog(cb) {
      logCb = cb
    },
  }
}
