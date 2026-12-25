// What the energy-flow diagram draws from one reading: where power comes from, the battery, where it goes.
import { storedKWh } from '../core/energy'
import { CAPACITY_WH, acOutW } from './energy'
import type { Status } from './protocol'

export interface FlowPart {
  label: string
  /** For the narrow chips. */
  short: string
  on: boolean
  text: string
  /** Power is moving: the line runs. */
  live: boolean
}

export interface Flow {
  grid: FlowPart
  solar: FlowPart
  outputs: FlowPart[]
  soc: number
  kwh: string
  /** What the battery gains (+) or loses (−), W. */
  net: number
  inW: number
  outW: number
}

/** limit: the charge limit, %; at it with the grid on, what comes in over what goes out is the station's own, not the battery's. */
export function flowOf(s: Status, limit = 100): Flow {
  const ac = acOutW(s)
  const usb = Math.round([...s.usbA, ...s.usbC].reduce((a, b) => a + b, 0))
  const gridOn = s.gridHz > 0 || s.acIn > 0
  // The 12 V output has no reading of its own: what goes out beyond the sockets and USB (a couple of W is rounding).
  const dcW = s.outTotal - (ac ?? 0) - usb
  const full = s.gridHz > 0 && s.soc >= limit && !s.balancing
  const offOn = (v: boolean) => (v ? 'увімкнено' : 'вимкнено')
  return {
    grid: { label: 'Мережа', short: 'Мережа', on: gridOn, text: s.acIn > 0 ? `${s.acIn} W` : gridOn ? 'є' : 'немає', live: s.acIn > 0 },
    solar: { label: 'Сонце', short: 'Сонце', on: s.dcIn > 0, text: s.dcIn > 0 ? `${s.dcIn} W` : 'немає', live: s.dcIn > 0 },
    outputs: [
      { label: 'Розетки 230 V', short: 'Розетки', on: s.outputs.ac, text: ac !== null ? `${ac} W` : offOn(s.outputs.ac), live: s.outputs.ac && ac !== 0 },
      { label: 'USB', short: 'USB', on: s.outputs.usb, text: s.outputs.usb ? `${usb} W` : 'вимкнено', live: s.outputs.usb && usb > 0 },
      { label: 'Вихід 12 V', short: '12 V', on: s.outputs.dc, text: offOn(s.outputs.dc), live: s.outputs.dc && dcW > 2 },
    ],
    soc: Math.round(s.soc),
    kwh: storedKWh(s.soc, CAPACITY_WH).toFixed(2).replace('.', ','),
    net: full ? 0 : s.inTotal - s.outTotal,
    inW: s.inTotal,
    outW: s.outTotal,
  }
}

/** The flows in words, for who does not see the drawing. */
export const flowSentence = (f: Flow): string =>
  `Мережа: ${f.grid.text}; сонце: ${f.solar.text}; заряд ${f.soc} %; ` + f.outputs.map((o) => `${o.label}: ${o.text}`).join('; ')

// The "Дуги" view: input on the left of the ring, output on the right; a half circle is 2400 W (the F2400's output).
const MAX_W = 2400

/** The SVG path of the arc for w watts, centred on the left (in) or right (out) of the ring; null for none.
 *  r/c: the arc's radius and the drawing's centre; minDeg: the least half-angle, so a small flow still shows. */
export function arcPath(w: number, side: 'in' | 'out', { r = 116, c = 150, minDeg = 0 } = {}): string | null {
  if (w <= 0) return null
  const half = Math.max(minDeg, (Math.min(w, MAX_W) / MAX_W) * 90)
  const mid = side === 'in' ? 180 : 0
  const at = (deg: number) => {
    const a = (deg * Math.PI) / 180
    return `${(c + r * Math.cos(a)).toFixed(1)} ${(c + r * Math.sin(a)).toFixed(1)}`
  }
  return `M${at(mid - half)} A${r} ${r} 0 0 1 ${at(mid + half)}`
}
