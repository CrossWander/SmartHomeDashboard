import { describe, expect, test } from 'vitest'
import type { Point } from '../history'
import { dayKeyParts, diffDay, exchangeDays } from './days'

const p = (m: number): Point => ({ t: m * 60_000, soc: 50, inW: 0, outW: 10, grid: false })

describe('days', () => {
  test('the key tells the station and the day', () => {
    expect(dayKeyParts('history:POWER-0084:2026-12-11')).toEqual({ station: 'POWER-0084', day: '2026-12-11' })
    expect(dayKeyParts('raw:POWER-0084:2026-12-11')).toBeNull()
  })

  test('minutes missing on either side', () => {
    expect(diffDay([p(1), p(2)], [p(2), p(3)])).toEqual({ toLocal: [p(3)], toCloud: [p(1)] })
  })

  test('exchange: a day only here goes up whole, a day only there comes down, a shared day swaps the gaps', async () => {
    const saved: Record<string, Point[]> = {}
    const sent: Record<string, Point[]> = {}
    const changed = await exchangeDays(
      { 'history:A:2026-12-10': [p(1)], 'history:A:2026-12-11': [p(5), p(6)] },
      [
        { key: 'history:A:2026-12-11', points: [p(6), p(7)] },
        { key: 'history:A:2026-12-09', points: [p(0)] },
      ],
      async (k, ps) => void (saved[k] = ps),
      async (k, ps) => void (sent[k] = ps),
    )
    expect(sent).toEqual({ 'history:A:2026-12-10': [p(1)], 'history:A:2026-12-11': [p(5)] })
    expect(saved).toEqual({ 'history:A:2026-12-11': [p(7)], 'history:A:2026-12-09': [p(0)] })
    expect(changed).toEqual({ changed: true, error: null })
    const same = await exchangeDays({ 'history:A:2026-12-11': [p(5)] }, [{ key: 'history:A:2026-12-11', points: [p(5)] }], async () => {}, async () => {})
    expect(same).toEqual({ changed: false, error: null })
  })

  test('a day that fails to go up does not cost the others: what comes down is kept, the rest still goes, the error is told', async () => {
    const saved: Record<string, Point[]> = {}
    const sent: Record<string, Point[]> = {}
    const late = new Error('хмара не відповіла за 30 с')
    const r = await exchangeDays(
      { 'history:A:2026-12-10': [p(1)], 'history:A:2026-12-11': [p(5)] },
      [{ key: 'history:A:2026-12-10', points: [p(2)] }],
      async (k, ps) => void (saved[k] = ps),
      async (k, ps) => {
        if (k.endsWith('12-10')) throw late
        sent[k] = ps
      },
    )
    expect(saved).toEqual({ 'history:A:2026-12-10': [p(2)] })
    expect(sent).toEqual({ 'history:A:2026-12-11': [p(5)] })
    expect(r).toEqual({ changed: true, error: late })
  })
})
