// A station brand: how to reach it and how to read what it sends. Everything else — history,
// scenarios, pages — works from the common Reading. Adding a brand = one driver next to fossibot/.
import type { Point } from './history'
import type { Reading, StationSettings } from './types'

export type Support = 'ok' | 'no-api' | 'insecure'
export type Resumed = 'connected' | 'unsupported' | 'unknown' | 'unbound' | 'cancelled'

/** The link to one station. It can only ask for the two readings — it never accepts arbitrary bytes. */
export interface Transport {
  /** Shows the browser's device picker and connects; resolves with the device name.
   *  showAll lists every nearby device, for a station whose name the filter misses. */
  connect(showAll?: boolean): Promise<string>
  /** Connects again to the device picked earlier, without a picker. */
  reconnect(): Promise<void>
  /**
   * Connects to the station the browser already allowed, the device `deviceId`, with no picker; while it is off or away,
   * waits for it to turn up. unsupported: the browser keeps no allowed devices (Chrome: a flag); unknown: it never
   * allowed this one; unbound: no device kept yet, and the name alone tells no station (every F2400 is «POWER-0084»);
   * cancelled: connect or disconnect came first. Absent: the link cannot.
   */
  resume?(name: string, deviceId: string | null): Promise<Resumed>
  /** The browser's own id of the device connected last, one per device and site; absent: the link has no such id. */
  deviceId?(): string | null
  /** The MAC the device picked last advertised, «08:92:72:3A:22:46»; null when it was not heard. */
  mac?(): string | null
  read(kind: 'status' | 'settings'): Promise<void>
  onData(cb: (chunk: Uint8Array) => void): void
  onDisconnect(cb: () => void): void
  disconnect(): void
  /** Human-readable connection steps, for the on-screen log. */
  onLog?(cb: (line: string) => void): void
}

/** Turns the bytes as they arrive into readings; counts what it had to throw away. */
export interface Parser<S extends Reading = Reading, C extends StationSettings = StationSettings> {
  push(chunk: Uint8Array): ({ status: S } | { settings: C })[]
  readonly rejected: number
  /** True once it started taking frames without a valid checksum. */
  readonly crcIgnored: boolean
}

export interface Driver<S extends Reading = Reading, C extends StationSettings = StationSettings> {
  /** Kept with each station in storage; never change it once released. */
  id: string
  /** Shown until the user names the station. */
  model: string
  capacityWh: number
  support(): Support
  transport(): Transport
  parser(): Parser<S, C>
  /** The readings from registers kept as they came (the cloud's live document), as the parser would give them. */
  decode?(s: number[], c: number[] | null): { status: S; settings: C | null }
  /** What the AC sockets give now, W; null when they are off or it cannot be told. */
  acOutW?(s: S): number | null
  /** Whether the AC sockets are switched on. */
  acOn?(s: S): boolean
  /** The grid charge powers it can be set to, W, lowest first. */
  chargeSteps?: readonly number[]
  /** Dev-only fake stations (/?demo, /?demo=2), the i-th of them; undefined in the build. */
  demo?: { transport(i: number): Transport; history(nowMs: number, i: number): Point[] }
}
