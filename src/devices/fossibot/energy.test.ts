import { describe, expect, test } from 'vitest'
import { CAPACITY_WH, acOutW } from './energy'
import { status } from './fixtures'

const on = { usb: true, dc: false, ac: true, light: false }

test('F2400 battery is 2048 Wh', () => {
  expect(CAPACITY_WH).toBe(2048)
})

describe('acOutW', () => {
  test('the sockets’ own reading, also with the 12 V output on', () => {
    expect(acOutW(status({ outTotal: 420, acOutW: 405, usbA: [7.5, 0], usbC: [7.5, 0, 0, 0], outputs: on }))).toBe(405)
    expect(acOutW(status({ outTotal: 420, acOutW: 380, outputs: { ...on, dc: true } }))).toBe(380)
  })
  test('none when the sockets are off', () => {
    expect(acOutW(status({ outTotal: 15, acOutW: 0, outputs: { ...on, ac: false } }))).toBeNull()
  })
})
