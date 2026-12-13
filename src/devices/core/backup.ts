// Everything the site keeps in this browser in one file: to move it to another browser or device, or to get it
// back after the browser's data is cleared. The site's own localStorage keys (smd-…) and every stored day.
import { dumpDays, replaceDays } from './history'

const APP = 'SmartHomeDashboard'
export type Backup = { app: typeof APP; saved: number; local: Record<string, string>; days: Record<string, unknown> }

// Not the account bookkeeping (smd-cloud-…): it says what this device has synced, and would mislead another one.
const own = (k: string) => k.startsWith('smd-') && !k.startsWith('smd-cloud-')
// Nor the Telegram bot's key, either way: a file must not hand it out, and a file handed over must not point the
// notifications at someone else's bot. This device keeps its own; an older file with the key restores without it.
const carried = (k: string) => own(k) && k !== 'smd-telegram'
const isDay = (k: string) => k.startsWith('history:') || k.startsWith('raw:')
const isMap = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v)
/** Every entry a minute of its kind: one broken entry would make the history unreadable for good once written back. */
const isMinutes = (k: string, v: unknown) =>
  Array.isArray(v) &&
  v.every((m) => isMap(m) && num(m.t) && (k.startsWith('raw:') ? Array.isArray(m.s) : num(m.soc) && num(m.inW) && num(m.outW)))

function ownKeys(): string[] {
  const keys: string[] = []
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)
    if (k && carried(k)) keys.push(k)
  }
  return keys
}

export async function makeBackup(nowMs: number): Promise<Backup> {
  return { app: APP, saved: nowMs, local: Object.fromEntries(ownKeys().map((k) => [k, localStorage.getItem(k)!])), days: await dumpDays() }
}

/** The backup a file holds, or null when it is not one of this site's: nothing else is ever written back. */
export function parseBackup(text: string): Backup | null {
  try {
    const b = JSON.parse(text)
    const ok =
      b?.app === APP &&
      typeof b.saved === 'number' &&
      isMap(b.local) &&
      Object.entries(b.local).every(([k, v]) => own(k) && typeof v === 'string') &&
      isMap(b.days) &&
      Object.entries(b.days).every(([k, v]) => isDay(k) && isMinutes(k, v))
    return ok ? b : null
  } catch {
    return null
  }
}

/** Puts the backup in place of all the site keeps here. The days go first: if they fail, nothing else is touched. */
export async function restoreBackup(b: Backup): Promise<void> {
  await replaceDays(b.days)
  for (const k of ownKeys()) localStorage.removeItem(k)
  for (const [k, v] of Object.entries(b.local)) if (carried(k)) localStorage.setItem(k, v)
}
