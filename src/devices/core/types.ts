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
  /** The station's own estimates, minutes (smoothed by the station before pages see them). */
  minutesToFull: number
  minutesLeft: number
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
