// What the pictures of Halcyon are told: the part of the day, how the station feels, who takes its watts.
import type { AnyStatus } from '../../devices/drivers'
import { acOutW, usbOutW } from '../../devices/fossibot/energy'
import { sunTimes } from '../../components/schedule/calm/calm'

const MIN = 60_000
export type DayPart = 'morning' | 'day' | 'evening' | 'night'
/** The light outside by the sun of that day. */
export function dayPart(now: number): DayPart {
  const { rise, set } = sunTimes(now)
  if (now < rise - 40 * MIN || now > set + 50 * MIN) return 'night'
  return now < rise + 90 * MIN ? 'morning' : now > set - 60 * MIN ? 'evening' : 'day'
}

/** worried: it wants a look; asleep: not on line, its numbers are old. */
export type Mood = 'calm' | 'happy' | 'worried' | 'asleep'

/** Who takes the watts of the stations on line now; what is on and takes nothing feeds nobody. */
export function fedBy(list: AnyStatus[]) {
  const sum = (f: (s: AnyStatus) => number) => list.reduce((a, s) => a + f(s), 0)
  return { usb: sum(usbOutW), ac: sum((s) => acOutW(s) ?? 0), lamp: sum((s) => s.lampW) }
}
