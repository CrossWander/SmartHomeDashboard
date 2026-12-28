import { describe, expect, test } from 'vitest'
import { FrameAssembler, crc16modbus, decodeSettings, decodeStatus, readCommand } from './protocol'
import { dcOutW } from './energy'
import { frame, regsFrom } from './fixtures'

describe('crc16modbus', () => {
  test('matches the known status request checksum', () => {
    expect(crc16modbus(new Uint8Array([0x11, 0x04, 0, 0, 0, 0x50]))).toBe(0xa6f2)
  })
  test('matches the known settings request checksum', () => {
    expect(crc16modbus(new Uint8Array([0x11, 0x03, 0, 0, 0, 0x50]))).toBe(0x6647)
  })
})

describe('read commands', () => {
  test('status request is byte-exact', () => {
    expect([...readCommand('status')]).toEqual([0x11, 0x04, 0, 0, 0, 0x50, 0xa6, 0xf2])
  })
  test('settings request is byte-exact', () => {
    expect([...readCommand('settings')]).toEqual([0x11, 0x03, 0, 0, 0, 0x50, 0x66, 0x47])
  })
  test('both literals carry their own valid CRC', () => {
    for (const kind of ['status', 'settings'] as const) {
      const b = readCommand(kind)
      const crc = crc16modbus(b.subarray(0, 6))
      expect([b[6], b[7]]).toEqual([crc >> 8, crc & 0xff])
    }
  })
  test('changing a returned command cannot change what is sent next', () => {
    const first = readCommand('status')
    first[1] = 0x10
    expect([...readCommand('status')]).toEqual([0x11, 0x04, 0, 0, 0, 0x50, 0xa6, 0xf2])
  })
  test('anything other than the two reads is refused', () => {
    expect(() => readCommand('write' as never)).toThrow()
  })
})

describe('FrameAssembler', () => {
  const regs = regsFrom({ 56: 410 })

  test('whole frame in one chunk gives one frame', () => {
    const frames = new FrameAssembler().push(frame(0x04, regs))
    expect(frames).toHaveLength(1)
    expect(frames[0].fn).toBe(0x04)
    expect(frames[0].regs[56]).toBe(410)
  })

  test('frame split into 20-byte chunks is emitted only after the last chunk', () => {
    const a = new FrameAssembler()
    const bytes = frame(0x04, regs)
    const out = []
    for (let i = 0; i < bytes.length; i += 20) {
      const got = a.push(bytes.subarray(i, i + 20))
      if (i + 20 < bytes.length) expect(got).toEqual([])
      out.push(...got)
    }
    expect(out).toHaveLength(1)
    expect(out[0].regs[56]).toBe(410)
  })

  test('garbage before the header is skipped', () => {
    const bytes = frame(0x03, regs)
    const frames = new FrameAssembler().push(new Uint8Array([0xff, 0x00, ...bytes]))
    expect(frames).toHaveLength(1)
    expect(frames[0].fn).toBe(0x03)
  })

  test('frame with a corrupted byte is dropped and the next good frame still comes through', () => {
    const a = new FrameAssembler()
    const bad = frame(0x04, regs)
    bad[100] ^= 0x01
    expect(a.push(bad)).toEqual([])
    expect(a.rejected).toBe(1)
    expect(a.push(frame(0x04, regs))).toHaveLength(1)
  })

  test('CRC sent low byte first is accepted too', () => {
    expect(new FrameAssembler().push(frame(0x04, regs, true))).toHaveLength(1)
  })

  test('if CRC never matches (our CRC assumption is wrong), frames are accepted from the third on', () => {
    const a = new FrameAssembler()
    const bad = () => {
      const f = frame(0x04, regs)
      f[166] ^= 0xff
      return f
    }
    expect(a.push(bad())).toEqual([])
    expect(a.push(bad())).toEqual([])
    const third = a.push(bad())
    expect(third).toHaveLength(1)
    expect(third[0].regs[56]).toBe(410)
    expect(a.crcIgnored).toBe(true)
  })

  test('a whole notification with a different header tail (as the working apps accept) is read from byte 6', () => {
    const f = frame(0x04, regs)
    const longer = new Uint8Array(190)
    longer.set(f)
    longer.set([0x00, 0xa0, 0x00, 0x5a], 2) // header bytes 2–5 differ, more registers follow
    const out = new FrameAssembler().push(longer)
    expect(out).toHaveLength(1)
    expect(out[0].fn).toBe(0x04)
    expect(out[0].regs[56]).toBe(410)
  })

  test('a notification of our own header that holds a cut-off reply and a whole one gives only the whole one', () => {
    const cut = frame(0x04, regsFrom({ 56: 480 })).subarray(0, 106)
    const whole = frame(0x04, regsFrom({ 3: 990, 56: 480 }))
    const out = new FrameAssembler().push(new Uint8Array([...cut, ...whole]))
    expect(out.map((f) => f.regs[56])).toEqual([480])
  })

  test('a damaged reply with two extra bytes is not read', () => {
    const f = frame(0x04, regs)
    f[118] ^= 0x01
    expect(new FrameAssembler().push(new Uint8Array([...f, 0, 0]))).toEqual([])
  })

  test('once the station has answered in our exact format, a notification of another shape is not read', () => {
    const a = new FrameAssembler()
    a.push(frame(0x04, regs))
    const other = new Uint8Array(190)
    other.set(frame(0x04, regsFrom({ 56: 990 })))
    other.set([0x00, 0xa0, 0x00, 0x5a], 2)
    expect(a.push(other)).toEqual([])
  })

  test('replies that each lost a chunk are never stitched together, and do not switch the CRC check off', () => {
    const a = new FrameAssembler()
    const out = []
    for (let n = 0; n < 4; n++) {
      const bytes = frame(0x04, regsFrom({ 56: 410, 66: 100 }))
      for (let i = 0; i < bytes.length; i += 20) if (n === 3 || i !== 60) out.push(...a.push(bytes.subarray(i, i + 20)))
    }
    expect(out.map((f) => f.regs[56])).toEqual([410])
    expect(a.crcIgnored).toBe(false)
  })
})

describe('decodeStatus', () => {
  test('the full capacity of the battery, as the station counts it: input 54, 0.1 Ah', () => {
    expect(decodeStatus(regsFrom({ 54: 388 })).fullAh).toBe(38.8)
  })

  // Live, 2026-12-28 14:41 and 14:44: with a laptop on USB-C the station's total is less than its port alone.
  test('the total is never less than the sockets and USB together', () => {
    expect(decodeStatus(regsFrom({ 34: 654, 39: 54, 41: 0x0200 })).outTotal).toBe(65)
    expect(decodeStatus(regsFrom({ 30: 1, 31: 1, 34: 585, 39: 50, 41: 0x0200 })).outTotal).toBe(59)
  })
  test('the 12 V output gets no watt out of the rounding of USB', () => {
    expect(dcOutW(decodeStatus(regsFrom({ 30: 75, 39: 8, 41: 0x0600 })))).toBe(0)
    expect(dcOutW(decodeStatus(regsFrom({ 30: 75, 39: 7, 41: 0x0600 })))).toBe(0)
  })
  test('the total stays when it is more: the 12 V output has no part of its own', () => {
    expect(decodeStatus(regsFrom({ 20: 36, 39: 90, 41: 0x0c00 })).outTotal).toBe(90)
  })
  // Live, 353 minutes of 21–25.12.2026 with the lamp on: input 15 is 10, and the total is the outputs and 1 W more.
  test('the lamp: input 15, 0.1 W, a part of the total and none of the 12 V output', () => {
    const on = decodeStatus(regsFrom({ 15: 10, 20: 43, 39: 44, 41: 0x1884 }))
    expect([on.lampW, on.outTotal, dcOutW(on)]).toEqual([1, 44, 0])
    const laptop = decodeStatus(regsFrom({ 15: 10, 34: 585, 39: 50, 41: 0x1200 }))
    expect([laptop.lampW, laptop.outTotal, dcOutW(laptop)]).toEqual([1, 60, 0])
    expect(dcOutW(decodeStatus(regsFrom({ 15: 10, 20: 36, 39: 67, 41: 0x1c00 })))).toBe(30)
    expect(decodeStatus(regsFrom({ 20: 36, 39: 36, 41: 0x0800 })).lampW).toBe(0)
  })

  const s = decodeStatus(
    regsFrom({
      3: 0, 4: 120, 6: 120, 18: 2301, 19: 500, 21: 9, 22: 0, 30: 75, 34: 75,
      39: 420, 41: 0x0a00, 53: 0, 55: 810, 56: 410, 58: 0, 59: 170,
    }),
  )

  test('scales values', () => {
    expect(s.acOutV).toBe(230.1)
    expect(s.acOutHz).toBe(50)
    expect(s.usbA[0]).toBe(7.5)
    expect(s.usbC[0]).toBe(7.5)
    expect(s.dcIn).toBe(120)
    expect(s.inTotal).toBe(120)
    expect(s.outTotal).toBe(420)
    // Input 20: the sockets alone (the live F2400 read it equal to the total, but for the lamp's minutes).
    expect(decodeStatus(regsFrom({ 20: 405, 39: 420 })).acOutW).toBe(405)
    // Register 21 is the grid voltage, 0.1 V (Sydpower's protocol); a live station read 2221 while charging from the grid — 222.1 V.
    expect(s).not.toHaveProperty('systemW')
    expect(s.gridV).toBe(0.9) // no grid: noise
    expect(decodeStatus(regsFrom({ 21: 2221, 22: 5000 })).gridV).toBe(222.1)
    expect(s.raw[21]).toBe(9)
    expect(s.soc).toBe(41)
    expect(s.minutesLeft).toBe(170)
    expect(s.minutesToFull).toBe(0)
  })

  test('reads output flags', () => {
    expect(s.outputs).toEqual({ usb: true, dc: false, ac: true, light: false })
  })

  test('input 48 b6: the BMS evens out the cells — the live F2400 set it with «повна» (b12) on reaching 100 % on the grid', () => {
    expect(decodeStatus(regsFrom({ 48: 0x9040 })).balancing).toBe(true)
    expect(decodeStatus(regsFrom({ 48: 0x8000 })).balancing).toBe(false)
  })

  test('faults: what the user is told, most urgent first, each once; the normal state in the BMS words is no fault', () => {
    // As the live F2400 read on battery (47: both switches on, 48: discharging) and charging (48: charging).
    expect(decodeStatus(regsFrom({ 47: 0x3000, 48: 0x4000 })).faults).toEqual([])
    expect(decodeStatus(regsFrom({ 47: 0x3000, 48: 0x8000 })).faults).toEqual([])
    expect(decodeStatus(regsFrom({ 47: 0x7041, 48: 0xf3c0 })).faults).toEqual([]) // every bit Sydpower says not to read as a fault
    expect(decodeStatus(regsFrom({ 47: 1 << 8, 48: 0x8000 | (1 << 3), 43: (1 << 2) | (1 << 4) })).faults).toEqual([
      'Розетки перевантажені — вимкніть частину приладів',
      'Батарея надто холодна — заряд зупинено',
    ])
    expect(decodeStatus(regsFrom({ 50: 1 << 1, 51: 1 << 2 })).faults).toEqual(['Порт USB-A перевантажений', 'Порт USB-C перевантажений'])
  })

  test('extra battery: 0 means not connected', () => {
    expect(s.extra).toEqual([null, 80])
  })

  test('extra battery percent has no float noise', () => {
    expect(decodeStatus(regsFrom({ 53: 164, 55: 322 })).extra).toEqual([15.4, 31.2])
  })

  test('keeps raw registers', () => {
    expect(s.raw).toHaveLength(80)
    expect(s.raw[56]).toBe(410)
  })
})

describe('decodeSettings', () => {
  test('decodes the registers the UI shows', () => {
    const s = decodeSettings(regsFrom({ 13: 5, 27: 2, 56: 1, 57: 0, 66: 100, 67: 1000 }))
    expect(s.acChargeLevel).toBe(5)
    expect(s.acChargeW).toBe(1100)
    expect(s.lightMode).toBe('sos')
    expect(s.keySound).toBe(true)
    expect(s.silentCharge).toBe(false)
    expect(s.dischargeLimit).toBe(10)
    expect(s.chargeLimit).toBe(100)
  })

  test('the station’s own timers, as the live F2400 is set: minutes, 0 = never', () => {
    const s = decodeSettings(regsFrom({ 59: 3, 60: 480, 61: 480, 68: 5, 70: 0 }))
    expect(s.offAfterMin).toEqual({ ac: 480, dc: 480, usb: 3 })
    expect(s.sleepAfterMin).toBe(5)
    expect(s.acOnWithGrid).toBe(false)
    expect(decodeSettings(regsFrom({ 70: 1 })).acOnWithGrid).toBe(true)
  })

  test('the battery and the firmware, as the live F2400 reports them: a board number in the high byte, 0 = not reported', () => {
    const s = decodeSettings(regsFrom({ 40: 552, 47: 78, 48: 73, 49: 90, 50: 42, 51: 0 }))
    expect(s.battery).toEqual({ type: 'LiFePO4', ah: 40 })
    expect(s.firmware).toEqual([
      { part: 'інвертор', hw: 0, sw: 78 }, { part: 'BMS', hw: 0, sw: 73 }, { part: 'сонячний вхід', hw: 0, sw: 90 }, { part: 'панель', hw: 0, sw: 42 },
    ])
    expect(decodeSettings(regsFrom({ 51: 0x0105 })).firmware).toEqual([{ part: 'зв’язок', hw: 1, sw: 5 }])
    expect(decodeSettings(regsFrom({})).battery).toBeNull()
  })
})
