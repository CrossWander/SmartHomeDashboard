import { outages, type Point } from './history'
import { clock, formatDuration } from './runway'

// «Фактично»: what the stations saw of the grid today until now, against the schedule. The house has power while any
// station sees the grid. A gap the site did not record counts as off when the station was off on both sides of it and
// kept feeding the house (as «Відключення» counts it); otherwise it is not known.

const MIN = 60_000
const hm = (t: number) => clock(new Date(t))

/** A stretch of today: off, on, or not recorded (the site was closed: it may still count as off). */
export type FactSegment = { from: number; to: number; kind: 'off' | 'on' | 'unseen' }
/** since: when the outage going on now began; null when there is none, or it is not known. */
export type Fact = { segments: FactSegment[]; since: number | null; text: string; short: string }

/** null when the site recorded under half an hour today: too little to compare. scheduled: the light by the schedule. */
export function actualDay(histories: Point[][], dayStart: number, nowMs: number, scheduled: (t: number) => boolean | null): Fact | null {
  const n = Math.max(0, Math.floor((nowMs - dayStart) / MIN))
  const light: (boolean | null)[] = Array(n).fill(null)
  const seen: boolean[] = Array(n).fill(false)
  const ix = (t: number) => Math.floor((t - dayStart) / MIN)
  const going: number[] = [] // starts of the outages going on now, by station
  for (const points of histories) {
    for (const o of outages(points, nowMs)) {
      if (o.end === null) going.push(o.start)
      for (let i = Math.max(0, ix(o.start)); i < Math.min(n, ix(o.end ?? nowMs)); i++) light[i] ??= false
    }
    for (const p of points) {
      const i = ix(p.t)
      if (i < 0 || i >= n || p.grid === undefined) continue
      seen[i] = true
      light[i] = p.grid || (light[i] ?? false)
    }
  }
  if (seen.filter(Boolean).length < 30) return null

  const segments: FactSegment[] = []
  const offRuns: [number, number][] = [] // minutes [from, to)
  for (let i = 0; i < n; i++) {
    const kind = !seen[i] ? 'unseen' : light[i] ? 'on' : 'off'
    const t = dayStart + i * MIN
    const last = segments.at(-1)
    if (last?.kind === kind) last.to = t + MIN
    else segments.push({ from: t, to: t + MIN, kind })
    if (light[i] !== false) continue
    const run = offRuns.at(-1)
    if (run?.[1] === i) run[1] = i + 1
    else offRuns.push([i, i + 1])
  }
  const current = n > 0 && light[n - 1] === false ? offRuns.at(-1)! : null
  // Begun before today: the station knows when.
  const since = !current ? null : current[0] > 0 ? dayStart + current[0] * MIN : going.length ? Math.min(...going) : null

  let total = 0
  let outside = 0
  let during = 0
  let unknown = 0
  let plan = 0
  for (let i = 0; i < n; i++) {
    const s = scheduled(dayStart + i * MIN)
    if (s === false) plan++
    if (light[i] === false) {
      total++
      if (s !== false) outside++
    } else if (light[i] === null) unknown++
    else if (s === false) during++
  }

  const dur = formatDuration
  const list = offRuns.map(([a, b]) => (current && b === n ? `з ${hm(since ?? dayStart + a * MIN)}` : `${hm(dayStart + a * MIN)}–${hm(dayStart + b * MIN)}`))
  const vs = [outside ? `поза графіком — ${dur(outside)}` : '', during ? `під час графіка світло ще було ${dur(during)}` : ''].filter(Boolean).join(', а ')
  const text = [
    total ? `Фактично світла не було: ${list.join(', ')} — ${dur(total)}.` : `Фактично світло сьогодні не зникало${unknown ? ', поки сайт був відкритий' : ''}.`,
    vs && `${vs[0].toUpperCase()}${vs.slice(1)}.`,
    unknown ? `Про ${dur(unknown)} сайт не знає — він був закритий.` : '',
  ]
    .filter(Boolean)
    .join(' ')
  const diff = total - plan
  const short = !total
    ? unknown
      ? 'Поки сайт був відкритий, світло не зникало.'
      : `Сьогодні світло не зникало${plan ? `, хоча за графіком мало не бути ${dur(plan)}` : ''}.`
    : unknown
      ? `Сьогодні без світла щонайменше ${dur(total)} — ще ${dur(unknown)} сайт був закритий.`
      : `Сьогодні без світла ${dur(total)} — ${Math.abs(diff) < 5 ? 'як за графіком' : `на ${dur(Math.abs(diff))} ${diff > 0 ? 'більше' : 'менше'}, ніж за графіком`}.`
  return { segments, since, text, short }
}
