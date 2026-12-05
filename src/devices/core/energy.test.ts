import { describe, expect, test } from 'vitest'
import { chargeEtaMin, storedKWh } from './energy'

describe('storedKWh', () => {
  test('41 % of 2048 Wh is 0.84 kWh', () => {
    expect(storedKWh(41, 2048)).toBe(0.84)
    expect(storedKWh(100, 2048)).toBe(2.05)
    expect(storedKWh(0, 2048)).toBe(0)
  })
  test('the battery size is the station’s', () => {
    expect(storedKWh(50, 1024)).toBe(0.51)
  })
})

describe('chargeEtaMin', () => {
  test('41 → 100 % at 1100 W takes about 66 minutes', () => {
    expect(chargeEtaMin(41, 100, 1100, 2048)).toBe(66) // 0.59 × 2048 Wh ÷ 1100 W
  })
  test('null when there is no charge power or the limit is reached', () => {
    expect(chargeEtaMin(41, 100, 0, 2048)).toBeNull()
    expect(chargeEtaMin(80, 80, 1100, 2048)).toBeNull()
    expect(chargeEtaMin(90, 80, 1100, 2048)).toBeNull()
  })
})
