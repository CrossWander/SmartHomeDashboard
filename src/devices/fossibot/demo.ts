// Dev-only fake station for looking at the UI without hardware: open /?demo.
// useStation() picks it only when import.meta.env.DEV, so it is not in the build.
import type { Transport } from '../core/driver'
import { CAPACITY_WH } from './energy'
import { frame, regsFrom } from './fixtures'
import type { Point } from '../core/history'

// Live state: on battery, no grid. 420 W out = AC 405 W + USB-A1 7.5 W + USB-C1 7.5 W. The second station: 78 %, 150 W.
const DEMO = [
  { name: 'POWER-DEMO', soc: 41, outW: 420 },
  { name: 'POWER-DEMO-2', soc: 78, outW: 150 },
]
const of = (i: number) => DEMO[i % DEMO.length]
// As the live station (2026-12-08): it takes about 45 W for itself, and its time left is to an empty battery.
const OWN_W = 45
const minutesLeft = (soc: number, outW: number) => Math.round((((soc / 100) * CAPACITY_WH) / (outW + OWN_W)) * 60)

/** A day: grid at full charge, an evening outage, a grid charge, a closed-site gap, then the outage going on now. */
export function demoHistory(nowMs: number, i = 0): Point[] {
  const { soc: SOC, outW: OUT_W } = of(i)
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
    soc += pct(outW + OWN_W)
  }

  const pts: Point[] = []
  let soc = 100
  for (let t = now - 1439 * M; t < current[0].t; t += M) {
    const grid = t < now - 18 * H || t >= now - 13.5 * H // evening outage 18 h to 13.5 h ago
    const outW = (grid ? 150 : 230) + Math.round(40 * Math.sin((now - t) / 20 / M))
    const inW = !grid ? 0 : soc < 100 ? 1100 : outW // charges at the 1100 W level, at full passes the load through
    soc = Math.min(100, soc + pct(inW - outW - (grid ? 0 : OWN_W)))
    const closed = t >= now - 8 * H && t < now - 6 * H // site was closed overnight
    if (!closed) pts.push({ t, soc: tenth(soc), inW, outW, grid })
  }
  return [...pts, ...current]
}

// The timers as the live F2400 is set: sockets and 12 V off after 8 h without a load, USB after 3 min, the station after 5 min unused.
const SETTINGS = regsFrom({ 13: 5, 40: 0x0228, 47: 78, 48: 73, 49: 90, 50: 42, 56: 1, 59: 3, 60: 480, 61: 480, 66: 100, 67: 1000, 68: 5 })

export function createDemoTransport(i = 0): Transport {
  const { name, soc, outW } = of(i)
  const STATUS = regsFrom({ 18: 2301, 19: 500, 20: outW - 15, 21: 9, 30: 75, 34: 75, 39: outW, 41: 0x0a00, 54: 388, 56: soc * 10, 59: minutesLeft(soc, outW) })
  let data: (chunk: Uint8Array) => void = () => {}
  return {
    connect: async () => name,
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
