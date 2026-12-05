import type { Status } from './protocol'

/** F2400 battery. */
export const CAPACITY_WH = 2048

/** AC sockets ≈ total output minus USB; unknown when the 12 V output also takes a share. */
export function acOutEstimateW(s: Status): number | null {
  if (!s.outputs.ac || s.outputs.dc) return null
  const usb = [...s.usbA, ...s.usbC].reduce((a, b) => a + b, 0)
  return Math.max(0, Math.round(s.outTotal - usb))
}
