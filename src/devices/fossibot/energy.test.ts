import { describe, expect, test } from 'vitest'
import { CAPACITY_WH, acOutEstimateW, chargeEtaMin, storedKWh } from './energy'
import { status } from './fixtures'

const on = { usb: true, dc: false, ac: true, light: false }

describe('storedKWh', () => {
  test('41 % of 2048 Wh is 0.84 kWh', () => {
    expect(CAPACITY_WH).toBe(2048)
    expect(storedKWh(41)).toBe(0.84)
    expect(storedKWh(100)).toBe(2.05)
    expect(storedKWh(0)).toBe(0)
  })
})

describe('chargeEtaMin', () => {
  test('41 → 100 % at 1100 W takes about 66 minutes', () => {
    expect(chargeEtaMin(41, 100, 1100)).toBe(66) // 0.59 × 2048 Wh ÷ 1100 W
  })
  test('null when there is no charge power or the limit is reached', () => {
    expect(chargeEtaMin(41, 100, 0)).toBeNull()
    expect(chargeEtaMin(80, 80, 1100)).toBeNull()
    expect(chargeEtaMin(90, 80, 1100)).toBeNull()
  })
})

describe('acOutEstimateW', () => {
  test('AC sockets are the total minus all USB ports', () => {
    expect(acOutEstimateW(status({ outTotal: 420, usbA: [7.5, 0], usbC: [7.5, 0, 0, 0], outputs: on }))).toBe(405)
  })
  test('unknown when AC is off or the 12 V output shares the total', () => {
    expect(acOutEstimateW(status({ outTotal: 15, outputs: { ...on, ac: false } }))).toBeNull()
    expect(acOutEstimateW(status({ outTotal: 420, outputs: { ...on, dc: true } }))).toBeNull()
  })
  test('never negative when the total lags behind the USB readings', () => {
    expect(acOutEstimateW(status({ outTotal: 10, usbC: [15, 0, 0, 0], outputs: on }))).toBe(0)
  })
})
