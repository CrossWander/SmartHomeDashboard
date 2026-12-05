import { describe, expect, test } from 'vitest'
import { CAPACITY_WH, acOutEstimateW } from './energy'
import { status } from './fixtures'

const on = { usb: true, dc: false, ac: true, light: false }

test('F2400 battery is 2048 Wh', () => {
  expect(CAPACITY_WH).toBe(2048)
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
