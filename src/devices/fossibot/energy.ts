import type { Status } from './protocol'

/** F2400 battery. */
export const CAPACITY_WH = 2048

/**
 * What the station takes itself with nothing plugged in, W: its boards, screen and radios. Measured on a live F2400 on
 * 2026-12-28: 0.15 A of its battery, 7.9 W, with only the lamp (1 W) on.
 * ponytail: one station's number; learn it as ownDraw.ts does its own if another one differs.
 */
export const IDLE_W = 7

/** What the AC sockets give, W, as the station reads them; null when they are off. */
export function acOutW(s: Status): number | null {
  return s.outputs.ac ? s.acOutW : null
}

/** What the USB ports give together, whole W. */
export const usbOutW = (s: Pick<Status, 'usbA' | 'usbC'>) => Math.round([...s.usbA, ...s.usbC].reduce((a, b) => a + b, 0))

/** What the 12 V output gives, W: it has no reading of its own, so what goes out beyond the sockets, USB and the lamp. */
export function dcOutW(s: Status): number {
  return Math.max(0, s.outTotal - usbOutW(s) - (acOutW(s) ?? 0) - s.lampW)
}
