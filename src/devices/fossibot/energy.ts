import type { Status } from './protocol'

/** F2400 battery. */
export const CAPACITY_WH = 2048

/** What the AC sockets give, W, as the station reads them; null when they are off. */
export function acOutW(s: Status): number | null {
  return s.outputs.ac ? s.acOutW : null
}
