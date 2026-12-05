import type { Point } from './history'

// The station does not count its cycles, so they are counted here: the charge the battery gave, in %
// (100 % = one full cycle). History keeps a week, so the sum is kept on its own, across weeks.
export type Wear = { since: number; t: number; ref: number; pct: number }

/**
 * Adds a minute. A rise of the charge moves the reference up; a drop counts once it is 1 % below it,
 * because minute averages of a resting battery flicker by 0.1 % and must not pile up into cycles.
 * A drop while the site was closed counts too: the battery lost that charge.
 */
export function addWear(w: Wear | null, p: Point): Wear {
  if (!w) return { since: p.t, t: p.t, ref: p.soc, pct: 0 }
  if (p.t <= w.t) return w
  if (p.soc > w.ref) return { ...w, t: p.t, ref: p.soc }
  if (p.soc <= w.ref - 1) return { ...w, t: p.t, ref: p.soc, pct: Math.round((w.pct + w.ref - p.soc) * 10) / 10 }
  return { ...w, t: p.t }
}

const KEY = (id: string) => `smd-battery-wear:${id}`
const OLD = 'smd-battery-wear' // kept before stations had names; the first station takes it

/** adopt: also take the count kept before stations had names (only the first station does). */
export function loadWear(id: string, adopt = false): Wear | null {
  try {
    const old = adopt ? localStorage.getItem(OLD) : null
    if (old !== null) localStorage.removeItem(OLD) // the station saves it under its own key at once
    const w = JSON.parse(localStorage.getItem(KEY(id)) ?? old ?? 'null')
    return w && ['since', 't', 'ref', 'pct'].every((k) => Number.isFinite(w[k])) ? w : null
  } catch {
    return null
  }
}

export function dropWear(id: string) {
  try {
    localStorage.removeItem(KEY(id))
  } catch {
    // nothing kept anyway
  }
}

export function saveWear(id: string, w: Wear | null) {
  try {
    localStorage.setItem(KEY(id), JSON.stringify(w))
  } catch {
    // Storage off or full: the count is not kept, but reading the station must not fail over it.
  }
}
