import type { Reading, StationSettings } from './types'
import { dayClock, formatDuration, runwayOf, vsPowerReturn } from './runway'
import type { ConnState } from './station'
import { tr } from '../../i18n/tr'

export type Health = { level: 'ok' | 'charging' | 'warn' | 'offline' | 'idle'; word: string; reason: string }

export const SHORT_OF_RETURN = tr`Станції не вистачить до світла за графіком`

/**
 * Why the station needs attention, or null. The header badge, the charge bar and the charge tile all follow it.
 * returnAt: when the power is due back by the schedule the user typed in, if any.
 */
export function attentionOf(s: Reading, settings: StationSettings | null, nowMs: number, returnAt: Date | null = null): string | null {
  const r = runwayOf(s, nowMs)
  // Charging (the grid back after an outage): a low charge only grows, and the sockets run from the grid.
  if (r.kind === 'charging') return null
  const limit = settings?.dischargeLimit ?? 10
  // At the limit the station shuts its sockets: nothing is drawn, so this is checked before the run time.
  if (s.soc <= limit) return tr`Заряд на порозі розряду — розетки можуть бути вимкнені`
  if (r.kind === 'discharging' && r.minutesLeft < 60) return tr`Сяде менш ніж за годину`
  // With the grid on the light is already here. The time is named: the detail mode shows it nowhere else.
  if (r.kind === 'discharging' && returnAt && !(s.gridHz > 0) && !vsPowerReturn(r.minutesLeft, s.outTotal, nowMs, returnAt).reaches)
    return `${SHORT_OF_RETURN} ~${dayClock(returnAt, nowMs)}`
  if (s.soc <= limit + 10) return tr`Заряд ${Math.round(s.soc)} % — близько до порогу розряду ${limit} %`
  return null
}

/** One word about the station for the header, with the reason when it needs attention. */
export function healthOf(
  state: ConnState,
  s: Reading | null,
  settings: StationSettings | null,
  nowMs: number,
  lastUpdate: number | null = null,
  returnAt: Date | null = null,
): Health {
  const link = { connecting: tr`Підключення…`, reconnecting: tr`Перепідключення…`, connected: tr`Підключено` } as Record<ConnState, string>
  if (!s) return { level: 'idle', word: link[state] ?? tr`Не підключено`, reason: '' }
  if (state !== 'connected') {
    const min = lastUpdate === null ? null : Math.floor((nowMs - lastUpdate) / 60_000)
    const reason = min === null ? '' : min < 1 ? tr`Дані менш ніж хвилину тому` : tr`Дані ${formatDuration(min)} тому`
    // A deliberate disconnect is not a lost link.
    return state === 'idle' ? { level: 'idle', word: tr`Не підключено`, reason } : { level: 'offline', word: tr`Немає зв’язку`, reason }
  }
  // The station's own fault first, before the charge: it may be why it does not charge.
  const f = s.faults ?? []
  if (f.length) return { level: 'warn', word: tr`Потребує уваги`, reason: f.length > 1 ? tr`${f[0]} · і ще ${f.length - 1}` : f[0] }
  const r = runwayOf(s, nowMs)
  if (r.kind === 'charging') return { level: 'charging', word: r.balancing ? tr`Вирівнює комірки` : tr`Заряджається`, reason: '' }
  const reason = attentionOf(s, settings, nowMs, returnAt)
  if (reason) return { level: 'warn', word: tr`Потребує уваги`, reason }
  return { level: 'ok', word: r.kind === 'discharging' ? tr`Працює від батареї` : tr`Працює`, reason: '' }
}
