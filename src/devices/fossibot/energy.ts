import type { Status } from './protocol'

/** F2400 battery. */
export const CAPACITY_WH = 2048

/** What the AC sockets give, W, as the station reads them; null when they are off. */
export function acOutW(s: Status): number | null {
  return s.outputs.ac ? s.acOutW : null
}

/** What the 12 V output gives, W: it has no reading of its own, so what goes out beyond the sockets and USB. */
export function dcOutW(s: Status): number {
  const usb = [...s.usbA, ...s.usbC].reduce((a, b) => a + b, 0)
  return Math.max(0, Math.round(s.outTotal - usb - (acOutW(s) ?? 0)))
}
