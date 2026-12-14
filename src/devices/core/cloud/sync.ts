// Which of the site's localStorage keys go to the account, and, key by key, whether to take the cloud's version or send
// this device's. Pure: cloud.ts does the reading and writing.

/** house: what the user sets, from any device. record: what piles up while a station is read, sent only from there. */
export type KeyClass = 'house' | 'record'

const HOUSE = new Set(['smd-scenarios', 'smd-queue', 'smd-tariff', 'smd-tariff-zones', 'smd-station-names', 'smd-flow-view', 'smd-mode', 'smd-stations', 'smd-return', 'smd-station-macs', 'smd-layout'])
const RECORD = new Set(['smd-fact-days'])
const RECORD_PREFIX = ['smd-days:', 'smd-battery-wear:', 'smd-battery-capacity:', 'smd-own-sockets-', 'smd-own-no-sockets-']

/** null: the key stays on this device (a new key too, until it is listed here). */
export function keyClass(key: string): KeyClass | null {
  if (HOUSE.has(key)) return 'house'
  return RECORD.has(key) || RECORD_PREFIX.some((p) => key.startsWith(p)) ? 'record' : null
}

/** FNV-1a, 32 bits: tells a value changed since it was synced, even if the tab closed before the write went out. */
export function fnv(s: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193)
  return (h >>> 0).toString(16).padStart(8, '0')
}

/** Per key: the hash of the value last synced and the time of that version in the cloud. */
export type Sent = Record<string, { h: string; at: number }>
export type CloudKeys = Record<string, { v: string; at: number }>

/**
 * What to take from the cloud. A key never synced here: the cloud's (a fresh device must not overwrite the account).
 * A newer cloud version: taken, unless a house key was changed here since — that change goes up instead.
 */
export function planPull(local: Record<string, string>, sent: Sent, cloud: CloudKeys): { apply: Record<string, string>; sent: Sent } {
  const apply: Record<string, string> = {}
  const next = { ...sent }
  for (const [k, c] of Object.entries(cloud)) {
    const cls = keyClass(k)
    if (!cls || typeof c?.v !== 'string' || typeof c.at !== 'number') continue // another shape: neither taken nor thrown on
    const s = sent[k]
    if (s && c.at <= s.at) continue
    const edited = s && k in local && fnv(local[k]) !== s.h
    if (cls === 'house' && edited) continue
    if (local[k] !== c.v) apply[k] = c.v
    next[k] = { h: fnv(c.v), at: c.at }
  }
  return { apply, sent: next }
}

/** What to send: keys changed here since synced; accumulated ones only from a device that reads a station now. */
export function planPush(local: Record<string, string>, sent: Sent, recording: boolean, nowMs: number) {
  const write: { key: string; v: string; at: number }[] = []
  const next = { ...sent }
  for (const [k, v] of Object.entries(local)) {
    const cls = keyClass(k)
    if (!cls || (cls === 'record' && !recording)) continue
    const h = fnv(v)
    if (sent[k]?.h === h) continue
    write.push({ key: k, v, at: nowMs })
    next[k] = { h, at: nowMs }
  }
  return { write, sent: next }
}
