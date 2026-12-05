import { afterEach, describe, expect, test, vi } from 'vitest'
import type { Point } from './history'
import { addWear, loadWear, saveWear, type Wear } from './wear'

const t0 = new Date(2026, 11, 1, 8, 0).getTime()
const MIN = 60_000
// One point a minute with these charges, from t0.
const pts = (socs: number[], from = t0): Point[] => socs.map((soc, i) => ({ t: from + i * MIN, soc, inW: 0, outW: 0 }))
const run = (points: Point[], w: Wear | null = null) => points.reduce<Wear | null>(addWear, w)
const range = (from: number, to: number) => Array.from({ length: Math.abs(to - from) + 1 }, (_, i) => from + Math.sign(to - from) * i)

describe('battery wear', () => {
  test('a full discharge from 100 % to 0 % is one cycle', () => {
    expect(run(pts(range(100, 0)))!.pct).toBe(100)
  })

  test('charging does not count, only what the battery gave', () => {
    const w = run(pts([...range(50, 30), ...range(31, 90), ...range(89, 70)]))!
    expect(w.pct).toBe(40)
  })

  test('a resting battery flickering by 0.1 % adds nothing', () => {
    expect(run(pts(Array.from({ length: 1000 }, (_, i) => (i % 2 ? 79.9 : 80))))!.pct).toBe(0)
  })

  test('a drop while the site was closed counts what the charge lost', () => {
    const w = run([...pts([80]), ...pts([60], t0 + 3 * 60 * MIN)])!
    expect(w.pct).toBe(20)
  })

  test('a minute already counted is not counted again (the same minute from history after a reload)', () => {
    const w = run(pts([80, 70]))!
    expect(addWear(w, pts([60], t0 + MIN)[0])).toBe(w)
  })

  test('counting starts at the first point', () => {
    expect(run(pts([90, 85]))).toEqual({ since: t0, t: t0 + MIN, ref: 85, pct: 5 })
  })
})

describe('kept between visits', () => {
  afterEach(() => vi.unstubAllGlobals())
  const memory = () => {
    const m = new Map<string, string>()
    return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }
  }

  test('what is saved comes back, per station', () => {
    vi.stubGlobal('localStorage', memory())
    const w = { since: t0, t: t0 + MIN, ref: 85, pct: 5 }
    saveWear('A', w)
    expect(loadWear('A')).toEqual(w)
    expect(loadWear('B')).toBeNull()
  })

  test('the first station takes the count kept before stations had names', () => {
    const s = memory()
    vi.stubGlobal('localStorage', s)
    const w = { since: t0, t: t0 + MIN, ref: 85, pct: 5 }
    s.setItem('smd-battery-wear', JSON.stringify(w))
    expect(loadWear('B')).toBeNull()
    expect(loadWear('A', true)).toEqual(w)
    expect(s.m.has('smd-battery-wear')).toBe(false)
  })

  test('nothing saved, or something broken: start over', () => {
    const s = memory()
    vi.stubGlobal('localStorage', s)
    expect(loadWear('A')).toBeNull()
    s.setItem('smd-battery-wear:A', '{"pct":"a lot"}')
    expect(loadWear('A')).toBeNull()
  })

  test('no storage at all: not kept, but nothing fails', () => {
    expect(() => saveWear('A', { since: t0, t: t0, ref: 80, pct: 0 })).not.toThrow()
    expect(loadWear('A')).toBeNull()
  })
})
