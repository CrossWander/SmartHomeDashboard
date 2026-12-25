// What the frame of the schedule (ScheduleView) hands to the picture of a show.
import type { Fact } from '../../devices/core/actual'
import type { DayView, Forecast } from '../../devices/core/hourly'
import type { compactStatus } from '../scheduleCompact'

/** compact: the state and a picture with no numbers on it; normal: with them; full: the day's facts and tomorrow too. */
export type Size = 'compact' | 'normal' | 'full'
export type Status = ReturnType<typeof compactStatus>
/** What a picture uses, for the legend of full; fact…: the strip under it. */
export type LegendKey = 'on' | 'off' | 'unknown' | 'band' | 'charge' | 'fore' | 'foreLine' | 'none' | 'limit' | 'factOff' | 'factOn' | 'factUnseen'
export type ShowProps = {
  /** The day drawn: today, and tomorrow when the user picks it in full. */
  day: DayView
  now: number
  f: Forecast
  /** The lowest charge a station stops at, %; null with none to count. */
  limit: number | null
  status: Status
  size: Size
  /** Today as the stations saw it; null for tomorrow and with too little recorded. */
  fact: Fact | null
  /** The light now is not as the schedule has it: from now on `day` holds what the stations see. */
  offPlan: boolean
  /** What to write at now: «зараз 41 %», «зараз» with no charge, «востаннє 14:02 · 41 %» with every station switched off. */
  nowTag: string
}
