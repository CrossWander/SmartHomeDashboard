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

const KEY = 'smd-battery-wear'

export function loadWear(): Wear | null {
  try {
    const w = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    return w && ['since', 't', 'ref', 'pct'].every((k) => Number.isFinite(w[k])) ? w : null
  } catch {
    return null
  }
}

export function saveWear(w: Wear | null) {
  try {
    localStorage.setItem(KEY, JSON.stringify(w))
  } catch {
    // Storage off or full: the count is not kept, but reading the station must not fail over it.
  }
}
