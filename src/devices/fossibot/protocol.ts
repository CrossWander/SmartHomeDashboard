// FOSSiBOT / Sydpower Modbus-over-BLE protocol — read side only.
// Source: ESP-FBot internals/README.md. There is deliberately no code here
// that can build a write or Wi-Fi command: the station has no auth and a bad
// settings write has bricked stations before.
import { tr } from '../../i18n/tr'
import { usbOutW } from './energy'

export const SERVICE_UUID = '0000a002-0000-1000-8000-00805f9b34fb'
export const WRITE_UUID = '0000c304-0000-1000-8000-00805f9b34fb'
export const NOTIFY_UUID = '0000c305-0000-1000-8000-00805f9b34fb'

const ADDRESS = 0x11
const REG_COUNT = 80
const FRAME_LEN = 6 + REG_COUNT * 2 + 2

export function crc16modbus(bytes: Uint8Array): number {
  let crc = 0xffff
  for (const b of bytes) {
    crc ^= b
    for (let i = 0; i < 8; i++) crc = crc & 1 ? (crc >> 1) ^ 0xa001 : crc >> 1
  }
  return crc
}

// The only two commands the site may ever send, as frozen literals (CRC high byte
// first, verified in protocol.test.ts). No builder exists that could make another.
const READS = Object.freeze({
  status: Object.freeze([0x11, 0x04, 0x00, 0x00, 0x00, 0x50, 0xa6, 0xf2]),
  settings: Object.freeze([0x11, 0x03, 0x00, 0x00, 0x00, 0x50, 0x66, 0x47]),
})

/** A fresh copy of one of the two read commands, so a caller cannot alter later sends. */
export function readCommand(kind: 'status' | 'settings'): Uint8Array {
  if (kind !== 'status' && kind !== 'settings') throw new Error(`not a read command: ${kind}`)
  return Uint8Array.from(READS[kind])
}

export type Frame = { fn: 0x03 | 0x04; regs: number[] }

const regsAt = (b: ArrayLike<number>): number[] =>
  Array.from({ length: REG_COUNT }, (_, i) => (b[6 + 2 * i] << 8) | b[7 + 2 * i])

const isStrictHeader = (b: ArrayLike<number>) =>
  b[0] === ADDRESS && (b[1] === 0x03 || b[1] === 0x04) && b[2] === 0 && b[3] === 0 && b[4] === 0 && b[5] === REG_COUNT

/** Reassembles 168-byte responses from BLE notification chunks of any size. */
export class FrameAssembler {
  rejected = 0
  /** CRC failed three times in a row with no success: our CRC assumption is wrong for this station. */
  crcIgnored = false
  private failsInRow = 0
  /** The station has answered in our exact format with a good CRC: other shapes are not its replies. */
  private exact = false
  private buf: number[] = []

  push(chunk: Uint8Array): Frame[] {
    // A notification that is a whole response of another header tail (more registers), from a
    // station that never answered in our exact format: read it the way ESP-FBot and the dandwhelan
    // app do — registers from byte 6 — rather than show nothing. Our own header always goes through
    // the CRC below: a notification of it can hold a cut-off reply before a whole one.
    const fn = chunk[1]
    if (
      !this.exact &&
      !this.buf.length &&
      chunk.length >= FRAME_LEN - 2 &&
      chunk[0] === ADDRESS &&
      (fn === 0x03 || fn === 0x04) &&
      !isStrictHeader(chunk)
    )
      return [{ fn, regs: regsAt(chunk) }]

    this.buf.push(...chunk)
    const frames: Frame[] = []
    for (;;) {
      const start = this.findHeader()
      if (start < 0) {
        this.buf = []
        break
      }
      this.buf.splice(0, start)
      if (this.buf.length < FRAME_LEN) break

      const bytes = new Uint8Array(this.buf.slice(0, FRAME_LEN))
      const crc = crc16modbus(bytes.subarray(0, FRAME_LEN - 2))
      const hi = bytes[FRAME_LEN - 2]
      const lo = bytes[FRAME_LEN - 1]
      // Request CRC is high byte first; response order is documented the same
      // way but unverified, so accept both.
      const crcOk = (hi === crc >> 8 && lo === (crc & 0xff)) || (lo === crc >> 8 && hi === (crc & 0xff))
      // Another reply starting inside: this one lost a chunk and was stitched to the next. Never
      // read, and not a sign that our CRC assumption is wrong.
      let stitched = false
      for (let i = 1; i + 6 <= FRAME_LEN && !stitched; i++) stitched = isStrictHeader(bytes.subarray(i))
      if (crcOk) {
        this.failsInRow = 0
        this.exact = true
      } else if (!stitched && !this.crcIgnored && ++this.failsInRow >= 3) this.crcIgnored = true // systematic, not noise
      if (crcOk || (this.crcIgnored && !stitched)) {
        frames.push({ fn: bytes[1] as 0x03 | 0x04, regs: regsAt(bytes) })
        this.buf.splice(0, FRAME_LEN)
      } else {
        this.rejected++
        this.buf.splice(0, 1)
      }
    }
    return frames
  }

  /** Index of the first position that is, or could still become, a response header. */
  private findHeader(): number {
    const b = this.buf
    for (let i = 0; i < b.length; i++) {
      const want = [ADDRESS, -1, 0, 0, 0, REG_COUNT]
      let ok = true
      for (let k = 0; k < want.length && i + k < b.length; k++) {
        const v = b[i + k]
        if (k === 1 ? v !== 0x03 && v !== 0x04 : v !== want[k]) {
          ok = false
          break
        }
      }
      if (ok) return i
    }
    return -1
  }
}

export interface Status {
  acIn: number
  dcIn: number
  inTotal: number
  acOutV: number
  acOutHz: number
  /** Grid voltage, V (input 21 of Sydpower's protocol); a little noise without the grid. */
  gridV: number
  gridHz: number
  usbA: [number, number]
  usbC: [number, number, number, number]
  outTotal: number
  /** The AC sockets alone, W (input 20 of Sydpower's protocol). */
  acOutW: number
  /** What the lamp takes, whole W; 0 when it is off. */
  lampW: number
  outputs: { usb: boolean; dc: boolean; ac: boolean; light: boolean }
  soc: number
  extra: [number | null, number | null]
  minutesToFull: number
  minutesLeft: number
  /** The load over the minutes of minutesLeft, W (`Reading`). */
  outSmoothed?: number
  /** The discharge limit, % (`Reading`). */
  floor?: number
  /** What the station reports wrong, said for the user, most urgent first. */
  faults: string[]
  /**
   * Input 48 b6: the BMS evens out the cells. The live F2400 set it with b12 «повна» the minute its charge showed 100 %,
   * kept taking 450 → 85 W for 6 min, then dropped both as it stopped (CSV of 2026-12-09).
   */
  balancing: boolean
  /** The battery's full capacity as the station counts it, Ah (input 54); the live F2400 kept 38.8 while its charge moved. */
  fullAh: number
  raw: number[]
}

const tenth = (r: number) => r / 10
const extraBattery = (r: number) => (r === 0 ? null : (r - 10) / 10)
const bit = (r: number, n: number) => ((r >> n) & 1) === 1

// The fault words of Sydpower's protocol (inputs 43–48, 50–51), bit by bit as ha-fossibot decodes them
// (github.com/iamslan/ha-fossibot, sydpower/registers.py): [input, bits, what the user is told], most urgent first.
// The BMS words 47 and 48 also carry normal state (switches on, charging, balancing): only the bits below are faults.
const SHORT = tr`Коротке замикання на розетках — від’єднайте прилади`
const OVERLOAD = tr`Розетки перевантажені — вимкніть частину приладів`
const INVERTER = tr`Збій інвертора`
const SOLAR = tr`Сонячний вхід поза нормою`
const DC12 = tr`Вихід 12 V перевантажений`
const FAULTS: [number, number[], string][] = [
  [43, [0, 7], SHORT], [44, [0, 5], SHORT],
  [43, [2, 3, 4, 6], OVERLOAD], [44, [1, 2, 3, 6], OVERLOAD],
  [47, [5], tr`Коротке замикання на виході батареї`],
  [47, [2, 3], tr`Батарея віддає завеликий струм — вимкніть частину приладів`],
  [47, [9], tr`Батарея перегріта — заряд зупинено`], [48, [2], tr`Батарея перегріта — заряд зупинено`],
  [47, [8], tr`Батарея надто холодна — заряд зупинено`], [48, [3], tr`Батарея надто холодна — заряд зупинено`],
  [47, [11], tr`Батарея перегріта — розряд зупинено`], [48, [0], tr`Батарея перегріта — розряд зупинено`],
  [47, [10], tr`Батарея надто холодна — розряд зупинено`], [48, [1], tr`Батарея надто холодна — розряд зупинено`],
  [48, [4], tr`Перегрілися ключі батареї`],
  [43, [15], tr`Температура станції поза нормою`],
  [45, [0], tr`Температура сонячного входу поза нормою`],
  [51, [7], tr`Температура панелі станції поза нормою`],
  [43, [14], tr`Напруга батареї поза нормою`],
  [45, [5], tr`Перенапруга батареї`],
  [47, [1], tr`Комірка батареї розряджена нижче норми`],
  [47, [4], tr`Батарея бере завеликий струм заряду`],
  [48, [5], tr`Збій контролера батареї`],
  [43, [8, 9, 10, 11], tr`Мережа поза нормою — станція може не заряджатися від неї`],
  [43, [13], tr`Системна помилка станції`],
  [43, [12], tr`Збій реле інвертора`],
  [43, [1, 5], INVERTER], [44, [4], INVERTER], [46, [1], INVERTER],
  [44, [8], tr`Збій датчика струму`],
  [45, [1, 2], SOLAR], [46, [0, 2, 3], SOLAR],
  [45, [3, 4], DC12], [51, [3, 4], DC12],
  [51, [0, 1, 2], tr`Порт USB-A перевантажений`],
  [50, [0, 1, 4, 5], tr`Порт USB-C перевантажений`],
  [50, [2], tr`Збій бездротової зарядки`],
]

function faultsOf(r: number[]): string[] {
  const out: string[] = []
  for (const [reg, bits, text] of FAULTS) if (bits.some((b) => bit(r[reg], b)) && !out.includes(text)) out.push(text)
  return out
}

export function decodeStatus(r: number[]): Status {
  const usbA: Status['usbA'] = [tenth(r[30]), tenth(r[31])]
  const usbC: Status['usbC'] = [tenth(r[34]), tenth(r[35]), tenth(r[36]), tenth(r[37])]
  // 0.1 W, though ha-fossibot takes it for whole ones: 10 with the lamp on, and the total is then 1 W over the outputs,
  // not 10 (live, 353 minutes).
  const lampW = Math.round(tenth(r[15]))
  return {
    acIn: r[3],
    dcIn: r[4],
    inTotal: r[6],
    acOutV: tenth(r[18]),
    acOutHz: tenth(r[19]),
    gridV: tenth(r[21]),
    gridHz: r[22] / 100,
    usbA,
    usbC,
    // With a laptop on USB-C the station's own total is less than its ports: 50 W against 59 in the same frame (live
    // 2026-12-28; never in the 983 minutes recorded without one). The 12 V output is only in the total.
    outTotal: Math.max(r[39], r[20] + usbOutW({ usbA, usbC }) + lampW),
    acOutW: r[20],
    lampW,
    outputs: { usb: bit(r[41], 9), dc: bit(r[41], 10), ac: bit(r[41], 11), light: bit(r[41], 12) },
    soc: tenth(r[56]),
    extra: [extraBattery(r[53]), extraBattery(r[55])],
    minutesToFull: r[58],
    minutesLeft: r[59],
    faults: faultsOf(r),
    balancing: bit(r[48], 6),
    fullAh: tenth(r[54]),
    raw: r,
  }
}

export interface Settings {
  acChargeLevel: number
  acChargeW: number
  lightMode: 'off' | 'on' | 'sos' | 'flash'
  keySound: boolean
  silentCharge: boolean
  dischargeLimit: number
  chargeLimit: number
  /** Outputs switch off by themselves after so many minutes without a load (holding 59–61); 0: never. */
  offAfterMin: { ac: number; dc: number; usb: number }
  /** The whole station switches off after so many minutes unused (holding 68); 0: never. */
  sleepAfterMin: number
  /** The sockets come on by themselves when the grid is back (holding 70). */
  acOnWithGrid: boolean
  /** The battery as built: chemistry and Ah (holding 40); null when not reported. */
  battery: { type: string; ah: number } | null
  /** The boards' firmware (holding 47–51): board number in the high byte, software in the low; unreported ones left out. */
  firmware: { part: string; hw: number; sw: number }[]
  raw: number[]
}

export const AC_CHARGE_W = [300, 500, 700, 900, 1100]
const LIGHT_MODES = ['off', 'on', 'sos', 'flash'] as const
// As ha-fossibot names them (sydpower/const.py); the live F2400: 0x0228 = LiFePO4, 40 Ah.
const BATTERY_TYPES: Record<number, string> = { 1: 'Li-ion', 2: 'LiFePO4', 3: tr`свинцево-кислотна` }
const BOARDS = [tr`інвертор`, 'BMS', tr`сонячний вхід`, tr`панель`, tr`зв’язок`]

export function decodeSettings(r: number[]): Settings {
  return {
    acChargeLevel: r[13],
    acChargeW: AC_CHARGE_W[r[13] - 1] ?? 0,
    lightMode: LIGHT_MODES[r[27]] ?? 'off',
    keySound: r[56] !== 0,
    silentCharge: r[57] !== 0,
    dischargeLimit: tenth(r[66]),
    chargeLimit: tenth(r[67]),
    // As ha-fossibot reads them (sydpower/modbus.py): minutes; the live F2400 was set to 480, 480, 3 and 5.
    offAfterMin: { ac: r[60], dc: r[61], usb: r[59] },
    sleepAfterMin: r[68],
    acOnWithGrid: r[70] !== 0,
    battery: r[40] ? { type: BATTERY_TYPES[r[40] >> 8] ?? tr`тип ${r[40] >> 8}`, ah: r[40] & 0xff } : null,
    firmware: BOARDS.flatMap((part, i) => (r[47 + i] ? [{ part, hw: r[47 + i] >> 8, sw: r[47 + i] & 0xff }] : [])),
    raw: r,
  }
}
