import { afterEach, describe, expect, test, vi } from 'vitest'
import { MinuteAggregator, dailyEnergy, downsample, gapKind, gapNote, historyCsv, lastBefore, outages, rawCsv, splitGaps, tickLabel, tickStepMin, timeTicks, trimHistory, type Point, type RawMinute } from './history'
import { status } from '../fossibot/fixtures'
import { demoHistory } from '../fossibot/demo'

const at = (h: number, m: number, s = 0) => new Date(2026, 10, 30, h, m, s).getTime()
const pt = (t: number): Point => ({ t, soc: 50, inW: 0, outW: 100 })

describe('MinuteAggregator', () => {
  test('emits the average of a minute once the next minute starts', () => {
    const a = new MinuteAggregator()
    expect(a.add(status({ soc: 42, outTotal: 400 }), at(12, 0, 5))).toBeNull()
    expect(a.add(status({ soc: 41, outTotal: 420 }), at(12, 0, 25))).toBeNull()
    expect(a.add(status({ soc: 40, outTotal: 440 }), at(12, 0, 45))).toBeNull()
    expect(a.add(status({ soc: 39, outTotal: 460 }), at(12, 1, 5))).toEqual({ t: at(12, 0), soc: 41, inW: 0, outW: 420, grid: false })
  })

  test('the grid counts as present for a minute when any sample saw grid frequency or AC input', () => {
    const a = new MinuteAggregator()
    const done = [
      a.add(status({}), at(12, 0, 5)),
      a.add(status({ gridHz: 50 }), at(12, 0, 25)),
      a.add(status({ acIn: 300 }), at(12, 1, 5)),
      a.add(status({}), at(12, 1, 25)),
      a.add(status({}), at(12, 2, 5)),
      a.add(status({}), at(12, 3, 5)),
    ].filter((p) => p)
    expect(done.map((p) => p!.grid)).toEqual([true, true, false])
  })
})

describe('outages', () => {
  /** n one-minute points from `from`, charge falling 1 % a minute, 600 W out. */
  const run = (from: number, n: number, grid: boolean | undefined, soc = 80): Point[] =>
    Array.from({ length: n }, (_, i) => ({ t: from + i * 60_000, soc: soc - i, inW: 0, outW: 600, grid }))

  test('a finished outage between grid minutes, with energy used and charge drop', () => {
    const p = [...run(at(12, 0), 5, true), ...run(at(12, 5), 5, false), ...run(at(12, 10), 2, true)]
    expect(outages(p, at(13, 0))).toEqual([
      { start: at(12, 5), end: at(12, 10), minutes: 5, usedKWh: 0.05, ownKWh: null, socFrom: 80, socTo: 76 },
    ])
  })

  test('an outage still going on has no end and lasts until now', () => {
    const p = [...run(at(12, 0), 3, true), ...run(at(12, 3), 10, false)]
    expect(outages(p, at(12, 14, 30))).toEqual([
      { start: at(12, 3), end: null, minutes: 12, usedKWh: 0.1, ownKWh: null, socFrom: 80, socTo: 71 },
    ])
  })

  test('one reading a minute arriving late (a slow connect): the newest minute 3 min old is still an outage going on', () => {
    const p = [...run(at(12, 0), 3, true), ...run(at(12, 3), 8, false)] // newest minute 12:10
    expect(outages(p, at(12, 13, 30))[0].end).toBeNull()
  })

  test('data that stopped mid-outage long ago ends at the last known minute', () => {
    const p = run(at(12, 0), 10, false)
    expect(outages(p, at(13, 0))[0]).toMatchObject({ end: at(12, 10), minutes: 10 })
  })

  test('one outage across a closed-site gap; newest first; short runs and unknown minutes are not outages', () => {
    const p = [
      ...run(at(8, 0), 1, false), // a single minute: a blip
      ...run(at(8, 1), 30, undefined), // saved before the grid was recorded
      ...run(at(9, 0), 3, false),
      ...run(at(10, 0), 2, false, 77), // site was closed 9:03–10:00, grid still off, charge kept falling
      ...run(at(10, 2), 5, true),
      ...run(at(11, 0), 4, false),
      ...run(at(11, 4), 1, true),
    ]
    const o = outages(p, at(12, 0), 2048)
    expect(o.map((x) => [x.start, x.end, x.minutes, x.usedKWh])).toEqual([
      [at(11, 0), at(11, 4), 4, 0.04],
      [at(9, 0), at(10, 2), 62, 0.07], // 50 Wh recorded + 1 % of 2048 Wh over the gap
    ])
  })

  test('charge that rose across a gap means the grid came back in between: two outages', () => {
    const p = [...run(at(8, 0), 30, false, 100), ...run(at(17, 30), 30, false, 95), ...run(at(18, 0), 2, true)]
    expect(outages(p, at(19, 0)).map((x) => [x.start, x.end])).toEqual([
      [at(17, 30), at(18, 0)],
      [at(8, 0), at(8, 30)],
    ])
  })

  test('energy used across a gap counts the charge the battery lost during it', () => {
    const p = [...run(at(9, 0), 3, false, 80), ...run(at(10, 0), 2, false, 70), ...run(at(10, 2), 1, true)]
    const [o] = outages(p, at(12, 0), 2048)
    expect(o.usedKWh).toBe(0.21) // 50 Wh recorded + 8 % of 2048 Wh
    expect(o.mixed).toBe(true) // the charge went to the appliances and to the station itself, and nothing tells them apart
    expect(outages(p.slice(0, 3), at(12, 0), 2048)[0].mixed).toBeUndefined()
  })

  test('what the station spent itself: the charge the battery lost past what went out', () => {
    // 4 hours at 50 W out, 90 → 70.9 % (391 Wh of 2048): 200 Wh to the appliances, the rest the station's own.
    const four = (over: Partial<Point> = {}): Point[] => [
      ...Array.from({ length: 240 }, (_, i) => ({ t: at(8, 0) + i * 60_000, soc: Math.round((90 - i * 0.08) * 10) / 10, inW: 0, outW: 50, grid: false, ...(i === 100 ? over : {}) })),
      { t: at(12, 0), soc: 71, inW: 0, outW: 50, grid: true },
    ]
    expect(outages(four(), at(13, 0), 2048)[0]).toMatchObject({ usedKWh: 0.2, ownKWh: 0.19 })
    expect(outages(four({ inW: 300 }), at(13, 0), 2048)[0].ownKWh).toBeNull() // the sun charged it meanwhile
    expect(outages(four(), at(13, 0))[0].ownKWh).toBeNull() // no battery size
    expect(outages(four().slice(-13), at(13, 0), 2048)[0].ownKWh).toBeNull() // under 1 %: mostly rounding
  })

  /** n one-minute points without the grid at a steady charge, 50 W out. */
  const steady = (from: number, n: number, soc: number): Point[] =>
    Array.from({ length: n }, (_, i) => ({ t: from + i * 60_000, soc, inW: 0, outW: 50, grid: false }))
  const DAY = 24 * 3600_000

  test('a long gap where the charge hardly fell (the station was off) is not an outage: it ends at the last record, a new one starts after', () => {
    // The live case: 95 % at 21:00, the station off overnight, 92 % at 16:30 next day.
    const p = [...steady(at(19, 40), 81, 95), ...steady(at(16, 30) + DAY, 5, 92)]
    expect(outages(p, at(16, 35) + DAY).map((x) => [x.start, x.end])).toEqual([
      [at(16, 30) + DAY, null],
      [at(19, 40), at(21, 1)],
    ])
  })

  test('a long gap where the charge kept falling (the station fed the house, the site was closed) stays one outage', () => {
    const p = [...steady(at(9, 0), 3, 80), ...steady(at(12, 0), 3, 70), ...run(at(12, 3), 1, true)]
    expect(outages(p, at(13, 0)).map((x) => [x.start, x.end])).toEqual([[at(9, 0), at(12, 3)]])
  })

  test('a gap of up to an hour stays one outage even when the charge did not move', () => {
    const p = [...steady(at(9, 0), 3, 80), ...steady(at(9, 50), 3, 80), ...run(at(9, 53), 1, true)]
    expect(outages(p, at(13, 0)).map((x) => [x.start, x.end])).toEqual([[at(9, 0), at(9, 53)]])
  })
})

describe('lastBefore', () => {
  test('the last point before a moment, or none', () => {
    const p = [pt(at(9, 0)), pt(at(10, 0)), pt(at(11, 0))]
    expect(lastBefore(p, at(10, 30))).toBe(p[1])
    expect(lastBefore(p, at(10, 0))).toBe(p[0])
    expect(lastBefore(p, at(8, 0))).toBeNull()
  })
})

describe('gapKind', () => {
  const p = (t: number, soc: number): Point => ({ t, soc, inW: 0, outW: 0 })

  test('the charge hardly fell: the station was off or nothing was drawing from it', () => {
    expect(gapKind(p(at(0, 0), 95), p(at(19, 30), 92))).toBe('off') // 0.15 % an hour
  })

  test('the charge fell at least 0.5 % an hour: the station fed the house', () => {
    expect(gapKind(p(at(9, 0), 80), p(at(12, 0), 70))).toBe('feeding')
    expect(gapKind(p(at(0, 0), 80), p(at(10, 0), 75))).toBe('feeding') // exactly 0.5 % an hour
  })

  test('the charge rose: the station was charging', () => {
    expect(gapKind(p(at(9, 0), 30), p(at(12, 0), 60))).toBe('charging')
  })

  test('each kind has its note for the chart', () => {
    expect(gapNote('off')).toBe('станція була вимкнена або без навантаження')
    expect(gapNote('feeding')).toBe('сайт не записував — станція живила дім')
    expect(gapNote('charging')).toBe('сайт не записував — станція заряджалась')
  })
})

describe('dailyEnergy', () => {
  const day = (d: number) => new Date(2026, 10, d).getTime()
  // One point a minute from `from` for `n` minutes.
  const run = (from: number, n: number, p: Partial<Point>): Point[] =>
    Array.from({ length: n }, (_, i) => ({ t: from + i * 60_000, soc: 50, inW: 0, outW: 0, grid: true, ...p }))

  test('a day of minutes: what the station gave and took, in kWh, and how much of the day was recorded', () => {
    const points = run(day(29), 1440, { outW: 100, inW: 50 })
    const [today, yesterday] = dailyEnergy(points, at(12, 30))
    expect(today).toMatchObject({ day: day(30), outKWh: 0, inKWh: 0, recordedMin: 0 })
    expect(yesterday).toEqual({ day: day(29), outKWh: 2.4, inKWh: 1.2, offMin: 0, recordedMin: 1440 })
  })

  test('the minutes the site was closed are not guessed: only the recorded ones count', () => {
    const points = [...run(day(29), 300, { outW: 200 }), ...run(day(29) + 900 * 60_000, 300, { outW: 200 })]
    expect(dailyEnergy(points, at(12, 30))[1]).toMatchObject({ outKWh: 2, recordedMin: 600 })
  })

  test('an outage across midnight counts in both days', () => {
    const points = [
      ...run(day(29) + 21 * 3600_000, 60, {}),
      ...run(day(29) + 22 * 3600_000, 240, { grid: false, outW: 300 }), // 22:00–02:00
      ...run(day(30) + 2 * 3600_000, 60, {}),
    ]
    const [today, yesterday] = dailyEnergy(points, at(12, 30))
    expect(yesterday.offMin).toBe(120)
    expect(today.offMin).toBe(120)
  })

  test('a week, newest first, with empty days kept', () => {
    const week = dailyEnergy([], at(12, 30))
    expect(week).toHaveLength(7)
    expect(week[0].day).toBe(day(30))
    expect(week[6].day).toBe(day(24))
  })
})

describe('historyCsv', () => {
  const HEAD = '﻿Час;Заряд, %;Отримує, W;Віддає, W;Мережа\r\n'

  test('a minute per row, for Excel set to Ukrainian: ";" between columns, decimal comma', () => {
    const csv = historyCsv([
      { t: at(8, 5), soc: 41.3, inW: 0, outW: 19, grid: false },
      { t: at(8, 6), soc: 41, inW: 352, outW: 20, grid: true },
    ])
    expect(csv).toBe(`${HEAD}2026-11-30 08:05;41,3;0;19;ні\r\n2026-11-30 08:06;41;352;20;так\r\n`)
  })

  test('a minute saved before the grid was recorded leaves that cell empty', () => {
    expect(historyCsv([pt(at(9, 0))])).toBe(`${HEAD}2026-11-30 09:00;50;0;100;\r\n`)
  })

  test('no minutes: just the header', () => {
    expect(historyCsv([])).toBe(HEAD)
  })
})

describe('tickStepMin', () => {
  test('time labels about 150 px apart as in the mockup (every 4 h on a desktop day), at least 3', () => {
    expect(tickStepMin(24 * 3600_000, 1096)).toBe(240)
    expect(tickStepMin(6 * 3600_000, 1096)).toBe(60)
    expect(tickStepMin(6 * 3600_000, 486)).toBe(120)
    expect(tickStepMin(6 * 3600_000, 168)).toBe(120)
    expect(tickStepMin(24 * 3600_000, 486)).toBe(480)
    expect(tickStepMin(24 * 3600_000, 168)).toBe(480)
    expect(tickStepMin(90 * 60_000, 486)).toBe(30)
    expect(tickStepMin(7 * 24 * 3600_000, 486)).toBe(1440)
  })

  test('15 minutes and an hour: labels every 5, 10 or 15 minutes', () => {
    expect(tickStepMin(15 * 60_000, 1096)).toBe(5)
    expect(tickStepMin(15 * 60_000, 168)).toBe(5)
    expect(tickStepMin(60 * 60_000, 1096)).toBe(10)
    expect(tickStepMin(60 * 60_000, 486)).toBe(30)
    expect(timeTicks(at(12, 2), at(12, 17), 1096).map((x) => x.label)).toEqual(['12:05', '12:10', '12:15'])
  })

  test('a week is labelled by day at any width: every day when there is room, every 2nd or 3rd when not', () => {
    const to = at(12, 0)
    const from = to - 7 * 24 * 3600_000
    const days = (w: number) => timeTicks(from, to, w).map((x) => x.label)
    expect(days(928)).toEqual(['вт 24', 'ср 25', 'чт 26', 'пт 27', 'сб 28', 'нд 29', 'пн 30'])
    expect(days(300)).toEqual(['вт 24', 'чт 26', 'сб 28', 'пн 30'])
    expect(days(198)).toEqual(['вт 24', 'пт 27', 'пн 30'])
    expect(timeTicks(at(6, 0), at(12, 0), 486).map((x) => x.label)).toEqual(['06:00', '08:00', '10:00', '12:00'])
  })

  test('hour labels, or weekday and date once the step is a day', () => {
    expect(tickLabel(at(14, 0), 60)).toBe('14:00')
    expect(tickLabel(at(0, 0), 1440)).toBe('пн 30')
  })
})

describe('downsample', () => {
  test('averages each block of minutes into one point at the block start', () => {
    const p = Array.from({ length: 20 }, (_, i) => ({ t: at(12, 0) + i * 60_000, soc: 100 - i, inW: i < 10 ? 0 : 100, outW: 300 }))
    expect(downsample(p, 10)).toEqual([
      { t: at(12, 0), soc: 95.5, inW: 0, outW: 300 },
      { t: at(12, 10), soc: 85.5, inW: 100, outW: 300 },
    ])
  })
})

describe('demo day', () => {
  test('a finished and an ongoing outage; energy used matches the charge drop of a 2048 Wh battery', () => {
    const now = at(12, 30, 20)
    const pts = demoHistory(now)
    expect(trimHistory(pts, now)).toHaveLength(pts.length)
    expect(pts.every((p) => p.soc >= 0 && p.soc <= 100 && p.inW <= 1100)).toBe(true)
    expect(pts.filter((p) => p.inW > 0).every((p) => p.grid)).toBe(true)

    const o = outages(pts, now, 2048)
    expect(o.map((x) => x.end === null)).toEqual([true, false])
    expect(o[0].socTo).toBe(41) // the live charge of the demo station
    for (const x of o) {
      const fromSoc = ((x.socFrom - x.socTo) / 100) * 2.048
      expect(Math.abs((x.usedKWh + x.ownKWh!) / fromSoc - 1)).toBeLessThan(0.02)
      expect(Math.abs((x.ownKWh! * 60_000) / x.minutes - 45)).toBeLessThan(6) // the station's own, as the live one: 42–48 W
    }
  })
})

describe('trimHistory', () => {
  test('keeps 7 days for the week chart, drops older points', () => {
    const now = at(12, 0)
    const old = pt(now - 7 * 24 * 3600_000 - 60_000)
    const fresh = pt(now - 6 * 24 * 3600_000)
    expect(trimHistory([old, fresh], now)).toEqual([fresh])
  })
})

describe('IndexedDB storage', () => {
  afterEach(() => vi.unstubAllGlobals())

  /** The storage functions with a fresh module, so no connection is left over from another test. */
  async function storage() {
    vi.resetModules()
    return import('./history')
  }

  /** Minimal IndexedDB stand-in; with closedFirst the first connection it hands out is already closed. */
  function fakeIndexedDB(closedFirst = true) {
    const data = new Map<string, unknown>()
    const puts: string[] = []
    const later = <T extends { onsuccess?: () => void }>(r: T, set: () => void) => {
      queueMicrotask(() => {
        set()
        r.onsuccess?.()
      })
      return r
    }
    type Req = { result?: unknown; onsuccess?: () => void }
    const db = (closed: boolean) => ({
      transaction: () => {
        if (closed) throw new DOMException('The database connection is closing.', 'InvalidStateError')
        const tx: { oncomplete?: () => void; onabort?: () => void; objectStore: () => unknown } = {
          objectStore: () => ({
            get: (k: string) => {
              const r: Req = {}
              return later(r, () => (r.result = data.get(k)))
            },
            getAllKeys: () => {
              const r: Req = {}
              return later(r, () => (r.result = [...data.keys()]))
            },
            put: (v: unknown, k: string) => (puts.push(k), data.set(k, v)),
            delete: (k: string) => data.delete(k),
          }),
        }
        // After every request: they settle in microtasks. abort: the browser drops the next transaction (a full disk).
        setTimeout(() => (idb.abort ? ((idb.abort = false), tx.onabort?.()) : tx.oncomplete?.()))
        return tx
      },
    })
    const idb = {
      data,
      puts,
      opens: 0,
      abort: false,
      open: () => {
        const r: Req = {}
        const conn = db(closedFirst && idb.opens === 0)
        idb.opens++
        return later(r, () => (r.result = conn))
      },
    }
    return idb
  }

  test('a closed database connection is reopened instead of failing for the rest of the session', async () => {
    const { loadHistory, saveHistory } = await storage()
    const idb = fakeIndexedDB()
    vi.stubGlobal('indexedDB', idb)
    await saveHistory('A', [pt(1)]) // the browser had closed the connection: fails quietly
    await saveHistory('A', [pt(2)])
    expect(idb.opens).toBe(2)
    expect(await loadHistory('A')).toEqual([pt(2)])
  })

  test('a save the browser aborts is not taken for done: it is waited for, and the next one opens the database afresh', async () => {
    const { saveHistory } = await storage()
    const idb = fakeIndexedDB(false)
    vi.stubGlobal('indexedDB', idb)
    idb.abort = true
    await saveHistory('A', [pt(at(10, 0))])
    await saveHistory('A', [pt(at(10, 1))])
    expect(idb.opens).toBe(2)
  })

  test('saving keeps minutes another window (or a failed load) left in storage', async () => {
    const { loadHistory, saveHistory } = await storage()
    vi.stubGlobal('indexedDB', fakeIndexedDB(false))
    await saveHistory('A', [pt(at(10, 0)), pt(at(10, 1))]) // window A
    await saveHistory('A', [pt(at(10, 1)), pt(at(10, 2))]) // window B, which never saw 10:00
    expect(await loadHistory('A')).toEqual([pt(at(10, 0)), pt(at(10, 1)), pt(at(10, 2))])
  })

  test('a save every minute rewrites only the day of the newest point, not the whole week', async () => {
    const { saveHistory } = await storage()
    const idb = fakeIndexedDB(false)
    vi.stubGlobal('indexedDB', idb)
    const yesterday = pt(at(0, 0) - 60_000)
    await saveHistory('A', [yesterday, pt(at(0, 0)), pt(at(0, 1))])
    expect(idb.puts).toEqual(['history:A:2026-11-30'])
    expect(idb.data.get('history:A:2026-11-30')).toEqual([pt(at(0, 0)), pt(at(0, 1))])
  })

  test('each station keeps its own days', async () => {
    const { loadHistory, saveHistory } = await storage()
    vi.stubGlobal('indexedDB', fakeIndexedDB(false))
    await saveHistory('A', [pt(at(10, 0))])
    await saveHistory('B', [pt(at(10, 1))])
    expect(await loadHistory('A')).toEqual([pt(at(10, 0))])
    expect(await loadHistory('B')).toEqual([pt(at(10, 1))])
  })

  const day = 24 * 3600_000

  test('loading reads every day back in order and drops days past a week', async () => {
    const { loadHistory } = await storage()
    const idb = fakeIndexedDB(false)
    vi.stubGlobal('indexedDB', idb)
    const old = pt(at(12, 0) - 9 * day)
    const y13 = pt(at(13, 0) - day)
    const today = pt(at(10, 0))
    idb.data.set('history:A:2026-11-21', [old])
    idb.data.set('history:A:2026-11-29', [y13])
    idb.data.set('history:A:2026-11-30', [today])
    expect(await loadHistory('A')).toEqual([y13, today])
    expect([...idb.data.keys()].sort()).toEqual(['history:A:2026-11-29', 'history:A:2026-11-30'])
  })

  test('one minute dated days ahead (a device whose clock ran ahead) does not cost the real days', async () => {
    vi.useFakeTimers({ now: at(12, 0), toFake: ['Date'] })
    const { loadHistory } = await storage()
    const idb = fakeIndexedDB(false)
    vi.stubGlobal('indexedDB', idb)
    const y13 = pt(at(13, 0) - day)
    const ahead = pt(at(10, 0) + 10 * day)
    idb.data.set('history:A:2026-11-29', [y13])
    idb.data.set('history:A:2026-12-10', [ahead])
    const got = await loadHistory('A')
    vi.useRealTimers()
    expect(got).toEqual([y13, ahead])
    expect(idb.data.has('history:A:2026-11-29')).toBe(true)
  })

  test('the first station takes the history and raw days stored before stations had names, the old single store too', async () => {
    const { loadHistory, loadRaw } = await storage()
    const idb = fakeIndexedDB(false)
    vi.stubGlobal('indexedDB', idb)
    const y12 = pt(at(12, 0) - day)
    const y13 = pt(at(13, 0) - day)
    const today = pt(at(10, 0))
    idb.data.set('fossibot-history', [y12]) // as stored before days
    idb.data.set('fossibot-history-2026-11-29', [y13])
    idb.data.set('fossibot-history-2026-11-30', [today])
    idb.data.set('fossibot-raw-2026-11-30', [raw(at(10, 0), 7)])
    expect(await loadHistory('B')).toEqual([]) // not the first station: leaves them
    expect(await loadHistory('A', true)).toEqual([y12, y13, today])
    expect([...idb.data.keys()].sort()).toEqual(['history:A:2026-11-29', 'history:A:2026-11-30', 'raw:A:2026-11-30'])
    expect(idb.data.get('history:A:2026-11-29')).toEqual([y12, y13])
    expect((await loadRaw('A')).map((m) => m.s[0])).toEqual([7])
  })

  test('forgetting a station deletes its history and raw days only', async () => {
    const { dropStationData, saveHistory, saveRaw } = await storage()
    const idb = fakeIndexedDB(false)
    vi.stubGlobal('indexedDB', idb)
    await saveHistory('A', [pt(at(10, 0))])
    await saveRaw('A', raw(at(10, 0), 1))
    await saveHistory('B', [pt(at(10, 0))])
    await dropStationData('A')
    expect([...idb.data.keys()]).toEqual(['history:B:2026-11-30'])
  })

  const raw = (t: number, v: number): RawMinute => ({ t, s: Array(80).fill(v) })

  test('a backup takes every station’s history and raw days, and gives them back in place of all that is stored', async () => {
    const { dumpDays, replaceDays, saveHistory, saveRaw } = await storage()
    const idb = fakeIndexedDB(false)
    vi.stubGlobal('indexedDB', idb)
    await saveHistory('A', [pt(at(10, 0))])
    await saveRaw('A', raw(at(10, 0), 1))
    await saveHistory('B', [pt(at(10, 1))])
    idb.data.set('fossibot-history', [pt(1)]) // not yet taken by a station: not a day of one
    const days = await dumpDays()
    expect(days).toEqual({
      'history:A:2026-11-30': [pt(at(10, 0))],
      'raw:A:2026-11-30': [raw(at(10, 0), 1)],
      'history:B:2026-11-30': [pt(at(10, 1))],
    })
    await saveHistory('C', [pt(at(11, 0))])
    await replaceDays({ 'history:A:2026-11-29': [pt(at(9, 0))] })
    expect(Object.fromEntries(idb.data)).toEqual({ 'history:A:2026-11-29': [pt(at(9, 0))] })
  })

  test('a failed restore says so instead of passing quietly', async () => {
    const { replaceDays } = await storage()
    vi.stubGlobal('indexedDB', fakeIndexedDB()) // the connection is already closed
    await expect(replaceDays({})).rejects.toThrow()
  })

  test('raw registers: each minute goes into its day and comes back in time order', async () => {
    const { saveRaw, loadRaw } = await storage()
    const idb = fakeIndexedDB(false)
    vi.stubGlobal('indexedDB', idb)
    await saveRaw('A', raw(at(23, 59) - day, 1))
    await saveRaw('A', raw(at(0, 1), 3))
    await saveRaw('A', raw(at(0, 0), 2))
    await saveRaw('B', raw(at(0, 2), 9))
    expect((await loadRaw('A')).map((m) => m.s[0])).toEqual([1, 2, 3])
    expect([...idb.data.keys()].sort()).toEqual(['raw:A:2026-11-29', 'raw:A:2026-11-30', 'raw:B:2026-11-30'])
  })

  test('raw days past the week are dropped; history days are left alone, and history loading leaves raw days alone', async () => {
    const { saveRaw, loadHistory } = await storage()
    const idb = fakeIndexedDB(false)
    vi.stubGlobal('indexedDB', idb)
    idb.data.set('raw:A:2026-11-22', [raw(at(12, 0) - 8 * day, 1)])
    idb.data.set('raw:A:2026-11-23', [raw(at(12, 0) - 7 * day, 1)])
    idb.data.set('history:A:2026-11-30', [pt(at(10, 0))])
    await saveRaw('A', raw(at(12, 0), 2))
    expect(await loadHistory('A')).toEqual([pt(at(10, 0))])
    expect([...idb.data.keys()].sort()).toEqual(['history:A:2026-11-30', 'raw:A:2026-11-23', 'raw:A:2026-11-30'])
  })
})

describe('rawCsv', () => {
  const regs = (v: number) => Array<number>(80).fill(v)
  const names = (p: string) => Array.from({ length: 80 }, (_, i) => `${p}${i}`).join(';')

  test('a row per minute: status registers, then settings carried on until they change', () => {
    const rows = rawCsv([
      { t: at(8, 5), s: regs(1), c: regs(7) },
      { t: at(8, 6), s: regs(2) },
      { t: at(8, 7), s: regs(3), c: regs(9) },
    ]).split('\r\n')
    expect(rows[0]).toBe(`﻿Час;${names('st')};${names('set')}`)
    expect(rows[1]).toBe(`2026-11-30 08:05;${regs(1).join(';')};${regs(7).join(';')}`)
    expect(rows[2]).toBe(`2026-11-30 08:06;${regs(2).join(';')};${regs(7).join(';')}`)
    expect(rows[3]).toBe(`2026-11-30 08:07;${regs(3).join(';')};${regs(9).join(';')}`)
    expect(rows[4]).toBe('')
  })

  test('before the first settings read the settings cells are empty', () => {
    expect(rawCsv([{ t: at(8, 5), s: regs(0) }]).split('\r\n')[1]).toBe(`2026-11-30 08:05;${regs(0).join(';')}${';'.repeat(80)}`)
  })

  // A restored backup file is not to be trusted: a cell Excel would run as a formula comes out empty.
  test('the CSVs carry numbers only: text slipped into the stored minutes never becomes an Excel formula', () => {
    const evil = '=HYPERLINK("http://x","y")' as unknown as number
    const raw = rawCsv([{ t: at(8, 5), s: [evil, ...regs(1).slice(1)], c: ['+1' as unknown as number, ...regs(2).slice(1)] }])
    expect(raw).not.toMatch(/[=+@]|HYPERLINK/)
    const hist = historyCsv([{ t: at(9, 0), soc: evil, inW: '-1+cmd' as unknown as number, outW: 100 }])
    expect(hist.split('\r\n')[1]).toBe('2026-11-30 09:00;;;100;')
  })
})

describe('splitGaps', () => {
  test('a gap longer than 2 minutes (site was closed) starts a new segment', () => {
    const p = [pt(at(12, 0)), pt(at(12, 1)), pt(at(12, 5))]
    expect(splitGaps(p)).toEqual([[p[0], p[1]], [p[2]]])
  })
})
