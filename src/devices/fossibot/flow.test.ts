import { describe, expect, test } from 'vitest'
import { arcPath, flowOf, flowSentence } from './flow'
import { status } from './fixtures'

const on = { usb: true, dc: false, ac: true, light: false }

describe('flowOf', () => {
  test('no grid: the battery feeds the sockets and USB; 12 V off', () => {
    const f = flowOf(status({ soc: 41, outTotal: 420, acOutW: 405, usbA: [7.5, 0], usbC: [7.5, 0, 0, 0], outputs: on }))
    expect(f.grid).toMatchObject({ on: false, text: 'немає', live: false })
    expect(f.solar).toMatchObject({ on: false, text: 'немає', live: false })
    expect(f.outputs.map((o) => [o.label, o.text, o.live])).toEqual([
      ['Розетки 230 V', '405 W', true],
      ['USB', '15 W', true],
      ['Вихід 12 V', 'вимкнено', false],
    ])
    expect(f).toMatchObject({ soc: 41, kwh: '0,84', net: -420, outW: 420 })
  })

  test('in a sentence, for who does not see the drawing', () =>
    expect(flowSentence(flowOf(status({ soc: 41, outTotal: 420, acOutW: 405, usbA: [15, 0], outputs: on })))).toBe(
      'Мережа: немає; сонце: немає; заряд 41 %; Розетки 230 V: 405 W; USB: 15 W; Вихід 12 V: вимкнено',
    ))

  test('grid charging: its watts flow in, the battery gains what the house does not take', () => {
    const f = flowOf(status({ soc: 60, gridHz: 50, acIn: 1100, inTotal: 1100, outTotal: 150, outputs: on }))
    expect(f.grid).toMatchObject({ on: true, text: '1100 W', live: true })
    expect(f.net).toBe(950)
    expect(f.inW).toBe(1100)
  })

  test('grid present but not taking power: «є», no moving line', () => {
    expect(flowOf(status({ soc: 100, gridHz: 50, acIn: 0 })).grid).toMatchObject({ on: true, text: 'є', live: false })
  })

  test('grid on and the battery full: what the station takes over the sockets is not the battery gaining', () => {
    const s = status({ soc: 100, gridHz: 50, acIn: 160, inTotal: 160, outTotal: 150 })
    expect(flowOf(s).net).toBe(0)
    expect(flowOf({ ...s, soc: 80 }, 80).net).toBe(0)
    expect(flowOf({ ...s, soc: 79.5 }, 80).net).toBe(10)
    expect(flowOf({ ...s, balancing: true }).net).toBe(10)
  })

  test('solar in watts when it gives any', () => {
    expect(flowOf(status({ dcIn: 180, inTotal: 180 })).solar).toMatchObject({ on: true, text: '180 W', live: true })
  })

  test('sockets with the 12 V output on: theirs read alone, 12 V just «увімкнено»', () => {
    const f = flowOf(status({ outTotal: 420, acOutW: 380, outputs: { ...on, dc: true } }))
    expect(f.outputs.map((o) => [o.text, o.live])).toEqual([
      ['380 W', true],
      ['0 W', false],
      ['увімкнено', true],
    ])
  })

  test('12 V switched on with nothing plugged in: on, but its line does not run', () => {
    const f = flowOf(status({ outTotal: 395, acOutW: 380, usbA: [15, 0], outputs: { ...on, dc: true } }))
    expect(f.outputs[2]).toMatchObject({ on: true, text: 'увімкнено', live: false }) // all of the 395 W is sockets and USB
  })
})

describe('arcPath', () => {
  test('the output arc on the right, a quarter circle for 1200 W; the input arc on the left', () => {
    expect(arcPath(1200, 'out')).toBe('M232.0 68.0 A116 116 0 0 1 232.0 232.0')
    expect(arcPath(1200, 'in')).toBe('M68.0 232.0 A116 116 0 0 1 68.0 68.0')
  })
  test('nothing for no watts; never past a half circle', () => {
    expect(arcPath(0, 'in')).toBeNull()
    expect(arcPath(9000, 'out')).toBe(arcPath(2400, 'out'))
  })
  test('a small drawing (the device card): its own radius and centre, and a small flow still makes a visible arc', () => {
    // 100 W would be 3.75° each side; the card shows at least 14°.
    expect(arcPath(100, 'out', { r: 44, c: 48, minDeg: 14 })).toBe('M90.7 37.4 A44 44 0 0 1 90.7 58.6')
  })
})
