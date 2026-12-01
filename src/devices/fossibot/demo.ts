// Dev-only fake station for looking at the UI without hardware: open /?demo.
// useStation() picks it only when import.meta.env.DEV, so it is not in the build.
import type { Transport } from './ble'
import { CAPACITY_WH } from './energy'
import { frame, regsFrom } from './fixtures'
import type { Point } from './history'

// Live state: on battery, no grid. 420 W out = AC 405 W + USB-A1 7.5 W + USB-C1 7.5 W.
const SOC = 41
const OUT_W = 420
// Only the energy above the 10 % discharge limit is usable.
const MINUTES_LEFT = Math.round(((((SOC - 10) / 100) * CAPACITY_WH) / OUT_W) * 60)

/** A day: grid at full charge, an evening outage, a grid charge, a closed-site gap, then the outage going on now. */
export function demoHistory(nowMs: number): Point[] {
  const M = 60_000
  const H = 60 * M
  const now = Math.floor(nowMs / M) * M
  const pct = (w: number) => (w / 60 / CAPACITY_WH) * 100 // charge moved by w watts in one minute
  const tenth = (soc: number) => Math.round(soc * 10) / 10

  // The current outage, built backwards from now so that it ends at the live charge.
  const current: Point[] = []
  for (let soc = SOC, i = 1; soc < 100; i++) {
    const outW = OUT_W + Math.round(40 * Math.sin(i / 15))
    current.unshift({ t: now - i * M, soc: tenth(soc), inW: 0, outW, grid: false })
    soc += pct(outW)
  }

  const pts: Point[] = []
  let soc = 100
  for (let t = now - 1439 * M; t < current[0].t; t += M) {
    const grid = t < now - 18 * H || t >= now - 13.5 * H // evening outage 18 h to 13.5 h ago
    const outW = (grid ? 150 : 230) + Math.round(40 * Math.sin((now - t) / 20 / M))
    const inW = !grid ? 0 : soc < 100 ? 1100 : outW // charges at the 1100 W level, at full passes the load through
    soc = Math.min(100, soc + pct(inW - outW))
    const closed = t >= now - 8 * H && t < now - 6 * H // site was closed overnight
    if (!closed) pts.push({ t, soc: tenth(soc), inW, outW, grid })
  }
  return [...pts, ...current]
}

const STATUS = regsFrom({ 18: 2301, 19: 500, 21: 9, 30: 75, 34: 75, 39: OUT_W, 41: 0x0a00, 56: SOC * 10, 59: MINUTES_LEFT })
const SETTINGS = regsFrom({ 13: 5, 56: 1, 66: 100, 67: 1000 })

export function createDemoTransport(): Transport {
  let data: (chunk: Uint8Array) => void = () => {}
  return {
    connect: async () => 'POWER-DEMO',
    reconnect: async () => {},
    read: async (kind) => {
      setTimeout(() => data(kind === 'status' ? frame(0x04, STATUS) : frame(0x03, SETTINGS)), 50)
    },
    onData: (cb) => {
      data = cb
    },
    onDisconnect: () => {},
    disconnect: () => {},
  }
}
