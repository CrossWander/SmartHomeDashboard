import { gapKind, gapNote, outages, type Point } from './history'
import { formatDuration } from './runway'
import { tr } from '../../i18n/tr'

/** off, on: the grid; low, empty, full: the charge under a mark, at the discharge limit, at the charge limit; gap: no data. */
export type EventTone = 'off' | 'on' | 'low' | 'empty' | 'full' | 'gap'
export type StationEvent = { t: number; text: string; tone: EventTone }

const MINUTE = 60_000
const GAP = 10 * MINUTE // shorter breaks in the data are not worth a line
const NEXT = 2 * MINUTE // a neighbour this close is the same stretch of data
const REARM = 3 // % past a threshold before it can be told again, so a wobble is one event

/**
 * What happened to the station, newest first, read back from the minute history:
 * grid lost and back, charge crossing 50 %, 20 % and the discharge limit, charged to the
 * charge limit, and long breaks in the data. Derived, not logged, so it survives a reload
 * and always agrees with the outages and the chart. Grid lost or back is told only when it was
 * seen: inside a break in the data its time is unknown, and the break is its own event.
 * The limit events need the settings; without them they are left out rather than guessed.
 */
export function stationEvents(
  points: Point[],
  nowMs: number,
  o: { dischargeLimit?: number; chargeLimit?: number } = {},
): StationEvent[] {
  const { dischargeLimit, chargeLimit = 100 } = o
  const out: StationEvent[] = []

  const index = new Map(points.map((p, i) => [p.t, i]))
  const seenOn = (p: Point | undefined, near: number) => p?.grid === true && Math.abs(p.t - near) <= NEXT
  for (const x of outages(points, nowMs)) {
    const first = index.get(x.start)!
    if (seenOn(points[first - 1], x.start)) out.push({ t: x.start, text: tr`Зникла мережа, живлення від батареї`, tone: 'off' })
    if (x.end !== null && seenOn(points[index.get(x.end - MINUTE)! + 1], x.end))
      out.push({ t: x.end, text: tr`Світло повернулося · не було ${formatDuration(x.minutes)}`, tone: 'on' })
  }

  const thresholds = dischargeLimit === undefined ? [50, 20] : [...new Set([50, 20, dischargeLimit])]
  const low = thresholds.map((th) => ({
    th,
    text: th === dischargeLimit ? tr`Заряд дійшов до порогу розряду ${th} %` : tr`Заряд нижче ${th} %`,
    tone: th === dischargeLimit ? ('empty' as const) : ('low' as const),
    armed: (points[0]?.soc ?? 0) > th,
  }))
  let fullArmed = (points[0]?.soc ?? 100) < chargeLimit

  points.forEach((p, i) => {
    const prev = points[i - 1]
    const gap = !!prev && p.t - prev.t > GAP
    // Crossed while nothing was recorded: when is not known, only that it was by the time the data came back.
    const told = (text: string) => (gap ? tr`${text} (за час без даних)` : text)
    if (gap) {
      const min = Math.round((p.t - prev.t - MINUTE) / MINUTE)
      // What the station did meanwhile, told by its charge, in the words the charts use.
      out.push({ t: prev.t + MINUTE, text: tr`Немає даних ${formatDuration(min)}: ${gapNote(gapKind(prev, p))}`, tone: 'gap' })
    }
    for (const l of low) {
      if (l.armed && p.soc <= l.th) {
        out.push({ t: p.t, text: told(l.text), tone: l.tone })
        l.armed = false
      } else if (p.soc >= l.th + REARM) l.armed = true
    }
    if (fullArmed && p.soc >= chargeLimit) {
      out.push({ t: p.t, text: told(tr`Заряджено до ${chargeLimit} %`), tone: 'full' })
      fullArmed = false
    } else if (p.soc <= chargeLimit - REARM) fullArmed = true
  })

  // Newest first; within one minute the later-found event is the later one.
  return out
    .map((e, i) => ({ e, i }))
    .sort((a, b) => b.e.t - a.e.t || b.i - a.i)
    .map((x) => x.e)
}
