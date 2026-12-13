// The days of history, browser and account side by side: each gets the minutes it lacks. A minute is known by its
// start (t), so the same minute recorded twice is one minute.
import type { Point } from '../history'

/** A day of one station in the account; key as in IndexedDB: "history:POWER-0084:2026-12-11". */
export type CloudDay = { key: string; points: Point[] }

export function dayKeyParts(key: string): { station: string; day: string } | null {
  const m = /^history:(.+):(\d{4}-\d{2}-\d{2})$/.exec(key)
  return m ? { station: m[1], day: m[2] } : null
}

export function diffDay(local: Point[], cloud: Point[]): { toLocal: Point[]; toCloud: Point[] } {
  const here = new Set(local.map((p) => p.t))
  const there = new Set(cloud.map((p) => p.t))
  return { toLocal: cloud.filter((p) => !here.has(p.t)), toCloud: local.filter((p) => !there.has(p.t)) }
}

/**
 * Swaps the missing minutes of every day on either side. changed: the browser got any. error: the first day that failed
 * to go up — the others still went, and what came down is kept.
 */
export async function exchangeDays(
  local: Record<string, Point[]>,
  cloud: CloudDay[],
  save: (key: string, points: Point[]) => Promise<void>,
  send: (key: string, points: Point[]) => Promise<void>,
): Promise<{ changed: boolean; error: unknown }> {
  const there = new Map(cloud.map((d) => [d.key, d.points]))
  let changed = false
  let error: unknown = null
  for (const key of new Set([...Object.keys(local), ...there.keys()])) {
    const { toLocal, toCloud } = diffDay(local[key] ?? [], there.get(key) ?? [])
    if (toLocal.length) {
      await save(key, toLocal)
      changed = true
    }
    if (toCloud.length) await send(key, toCloud).catch((e) => void (error ??= e))
  }
  return { changed, error }
}
