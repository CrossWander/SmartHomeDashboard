// «Втрати за тиждень» on «Енергія»: how much of what goes in comes out, charging and on battery, told only from
// stretches the site recorded whole (while it is closed nothing is recorded, and nothing is guessed).
import type { Point } from './history'
import { formatDuration } from './runway'

const GAP = 2 * 60_000
/** Below this a step of the charge (0,1 % is 2 Wh) or a single minute weighs too much to tell a percentage. */
const ENOUGH_WH = 200

/** One side over the stored week: what went in and what came out, Wh, over the minutes counted; seen: minutes of it recorded at all. */
export type Side = { inWh: number; outWh: number; minutes: number; seen: number }
export type Losses = { charge: Side; discharge: Side }

/** Runs of minutes recorded back to back where keep holds. */
function runs(points: Point[], keep: (p: Point) => boolean): Point[][] {
  const out: Point[][] = []
  let run: Point[] = []
  for (const p of points) {
    const prev = run.at(-1)
    if (!keep(p) || (prev && p.t - prev.t > GAP)) {
      if (run.length) out.push(run)
      run = []
    }
    if (keep(p)) run.push(p)
  }
  if (run.length) out.push(run)
  return out
}

/**
 * The energy between a run's first and last minute against the charge it moved. A run counts with at least 1 % of
 * charge moved and no more energy out than in (a jump of the station's estimate would say over 100 %).
 */
function side(points: Point[], keep: (p: Point) => boolean, count: (run: Point[]) => { inWh: number; outWh: number; minutes: number }): Side {
  const s: Side = { inWh: 0, outWh: 0, minutes: 0, seen: points.filter(keep).length }
  for (const run of runs(points, keep)) {
    const { inWh, outWh, minutes } = count(run)
    if (Math.min(inWh, outWh) < 0 || outWh > inWh) continue
    s.inWh += inWh
    s.outWh += outWh
    s.minutes += minutes
  }
  return s
}

export function losses(points: Point[], capacityWh: number): Losses {
  const wh = (soc: number) => (soc / 100) * capacityWh
  const moved = (soc: number) => (soc >= 1 ? wh(soc) : -1) // under 1 %: not counted
  const sum = (run: Point[], w: (p: Point) => number) => run.slice(1).reduce((a, p) => a + w(p) / 60, 0)
  return {
    // From the grid (or the sun) past what went straight on to the appliances, against what the battery gained; cut
    // where the charge stopped rising: full, the station only keeps itself on the grid.
    charge: side(
      points,
      (p) => p.grid === true && p.inW > p.outW,
      (r) => {
        const top = r.reduce((m, p, i) => (p.soc > r[m].soc ? i : m), 0)
        const run = r.slice(0, top + 1)
        return { inWh: sum(run, (p) => p.inW - p.outW), outWh: moved(run[top].soc - run[0].soc), minutes: top }
      },
    ),
    // What the battery gave against what went out; not with the sun charging it meanwhile.
    discharge: side(
      points,
      (p) => p.grid === false && p.inW <= 4,
      (run) => ({ inWh: moved(run[0].soc - run.at(-1)!.soc), outWh: sum(run, (p) => p.outW), minutes: run.length - 1 }),
    ),
  }
}

const kwh = (wh: number) => (wh / 1000).toFixed(2).replace('.', ',')
const share = (s: Side) => s.outWh / s.inWh
const told = (s: Side) => s.inWh >= ENOUGH_WH

/** What of a grid kWh reaches the appliances through the battery; null until both sides are told. */
export const overall = ({ charge, discharge }: Losses) => (told(charge) && told(discharge) ? share(charge) * share(discharge) : null)

/** The card: a tile for each side and for both together, and a note on what it is counted from. */
export function lossCard({ charge, discharge }: Losses): { stats: { k: string; v: string; n: string }[]; note: string } {
  const tile = (k: string, s: Side, from: string, to: string, what: [string, string]) =>
    told(s)
      ? { k, v: `${Math.round(share(s) * 100)} %`, n: `${from} ${kwh(s.inWh)} kWh → ${to} ${kwh(s.outWh)} kWh` }
      : { k, v: '—', n: s.seen ? `мало даних: сайт бачив ${what[0]} лише ${formatDuration(s.seen)}` : `мало даних: сайт ще не бачив ${what[1]}` }
  const both = told(charge) && told(discharge)
  const total = share(charge) * share(discharge)
  const missing = [!told(charge) && 'зарядку', !told(discharge) && 'відключення'].filter(Boolean).join(' й ')
  const counted = [told(charge) && `зарядка — ${formatDuration(charge.minutes)}`, told(discharge) && `розряд — ${formatDuration(discharge.minutes)}`].filter(Boolean)
  const how = [
    !told(charge) && 'Зарядка рахується, коли сайт відкритий і станція підключена, поки вона заряджається.',
    !told(discharge) && `Розряд${told(charge) ? ' рахується,' : ' —'} коли сайт відкритий під час відключення.`,
  ].filter(Boolean)
  return {
    stats: [
      tile('Зарядка', charge, 'з мережі', 'у батарею', ['зарядку', 'зарядки']),
      tile('Розряд', discharge, 'з батареї', 'приладам', ['відключення', 'відключення']),
      both
        ? { k: 'З мережі до приладів', v: `≈${Math.round(total * 100)} %`, n: `з кожного 1 kWh доходить ~${total.toFixed(2).replace('.', ',')} kWh` }
        : { k: 'З мережі до приладів', v: '—', n: `з’явиться, коли сайт побачить ${missing} від початку до кінця` },
    ],
    note: [
      `За 7 днів, лише відрізки, які сайт бачив від початку до кінця${counted.length ? `: ${counted.join(', ')}` : ''}.`,
      ...(both ? ['Чим менше навантаження, тим більша частка йде на саму станцію.'] : how),
    ].join(' '),
  }
}
