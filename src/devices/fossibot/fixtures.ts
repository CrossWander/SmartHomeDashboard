// Test helpers: build station responses and decoded values from a few registers.
import { crc16modbus, decodeStatus, type Status } from './protocol'

export function regsFrom(values: Record<number, number>): number[] {
  const regs = new Array(80).fill(0)
  for (const [i, v] of Object.entries(values)) regs[Number(i)] = v
  return regs
}

/** A 168-byte response exactly as the station sends it. */
export function frame(fn: 0x03 | 0x04, regs: number[], crcLowFirst = false): Uint8Array {
  const out = new Uint8Array(168)
  out.set([0x11, fn, 0, 0, 0, 0x50])
  regs.forEach((r, i) => {
    out[6 + 2 * i] = r >> 8
    out[7 + 2 * i] = r & 0xff
  })
  const crc = crc16modbus(out.subarray(0, 166))
  out[166] = crcLowFirst ? crc & 0xff : crc >> 8
  out[167] = crcLowFirst ? crc >> 8 : crc & 0xff
  return out
}

/** A Status with everything zero except the given fields. */
export function status(fields: Partial<Status>): Status {
  return { ...decodeStatus(regsFrom({})), ...fields }
}
