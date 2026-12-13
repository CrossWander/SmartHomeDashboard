// FOSSiBOT F2400 over Web Bluetooth (Modbus-like frames, read-only).
import type { Driver } from '../core/driver'
import { bluetoothSupport, createWebBluetoothTransport } from './ble'
import { createDemoTransport, demoHistory } from './demo'
import { CAPACITY_WH, acOutW } from './energy'
import { AC_CHARGE_W, FrameAssembler, decodeSettings, decodeStatus, type Settings, type Status } from './protocol'

export const fossibotF2400: Driver<Status, Settings> = {
  id: 'fossibot-f2400',
  model: 'FOSSiBOT F2400',
  capacityWh: CAPACITY_WH,
  support: bluetoothSupport,
  transport: createWebBluetoothTransport,
  acOutW,
  acOn: (s) => s.outputs.ac,
  chargeSteps: AC_CHARGE_W,
  parser() {
    const asm = new FrameAssembler()
    return {
      push: (chunk) => asm.push(chunk).map((f) => (f.fn === 0x04 ? { status: decodeStatus(f.regs) } : { settings: decodeSettings(f.regs) })),
      get rejected() {
        return asm.rejected
      },
      get crcIgnored() {
        return asm.crcIgnored
      },
    }
  },
  decode: (s, c) => ({ status: decodeStatus(s), settings: c ? decodeSettings(c) : null }),
  // The constant folds away in the build, and the demo with it.
  demo: import.meta.env.DEV ? { transport: createDemoTransport, history: demoHistory } : undefined,
}
