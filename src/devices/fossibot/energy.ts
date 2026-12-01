import type { Status } from './protocol'

/** F2400 battery. */
export const CAPACITY_WH = 2048

export const storedKWh = (soc: number) => Math.round((soc / 100) * CAPACITY_WH / 10) / 100

/** Minutes from soc to the charge limit at the set AC charge power; null when it will not charge. */
export function chargeEtaMin(soc: number, chargeLimit: number, acChargeW: number): number | null {
  if (acChargeW <= 0 || soc >= chargeLimit) return null
  return Math.round((((chargeLimit - soc) / 100) * CAPACITY_WH * 60) / acChargeW)
}

/** AC sockets ≈ total output minus USB; unknown when the 12 V output also takes a share. */
export function acOutEstimateW(s: Status): number | null {
  if (!s.outputs.ac || s.outputs.dc) return null
  const usb = [...s.usbA, ...s.usbC].reduce((a, b) => a + b, 0)
  return Math.max(0, Math.round(s.outTotal - usb))
}
