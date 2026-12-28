// What every station gives, whatever the brand. A driver's own Status and Settings are supersets:
// pages that show brand details (outputs, USB ports, registers) keep the driver's types.

export interface Reading {
  /** Charge, %. */
  soc: number
  /** Total input and output, W. */
  inTotal: number
  outTotal: number
  /** Grid frequency, Hz, and grid input, W: either above zero means there is power. */
  gridHz: number
  acIn: number
  /** DC input (solar panels or a car), W. */
  dcIn: number
  /** The station's own estimates, minutes (smoothed by the station before pages see them); minutesLeft: to an empty battery. */
  minutesToFull: number
  minutesLeft: number
  /** outTotal over the same minutes as minutesLeft (put in by station.ts): only this one may be counted together with it. */
  outSmoothed?: number
  /** The discharge limit, %, where it switches its outputs off (put in by station.ts): the time left is told to it. */
  floor?: number
  /** What the station reports wrong, said for the user, most urgent first; absent when the brand does not say. */
  faults?: string[]
  /** The BMS evens out the cells: on the grid at 100 %, the input falling to nothing; absent when the brand does not say. */
  balancing?: boolean
  /** Registers as received, for diagnostics and recording. */
  raw: number[]
}

export interface StationSettings {
  /** Charge limits, %. */
  chargeLimit: number
  dischargeLimit: number
  /** Grid charge power it is set to, W. */
  acChargeW: number
  raw: number[]
}
