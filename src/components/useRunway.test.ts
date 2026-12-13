import { afterEach, expect, test, vi } from 'vitest'
import { effectScope, nextTick, shallowRef } from 'vue'
import { useSchedule } from '../devices/core/schedule'
import { status } from '../devices/fossibot/fixtures'
import { useRunway } from './useRunway'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

test('the time from the schedule follows the clock: the next outage shows its own return, not the one before', async () => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} })
  vi.useFakeTimers({ now: new Date(2026, 11, 8, 12, 0).getTime(), toFake: ['Date'] })
  const sch = useSchedule()
  sch.queue.value = '14.1'
  await nextTick() // the queue's watcher empties the days first
  // Off 12:00–13:00 and 15:00–17:00.
  sch.days.value = { '2026-12-08': Array.from({ length: 48 }, (_, i) => !((i >= 24 && i < 26) || (i >= 30 && i < 34))) }
  const st = shallowRef(status({ soc: 50, outTotal: 100 }))
  const scope = effectScope()
  const r = scope.run(() => useRunway({ get status() { return st.value } }))!
  expect(r.returnAt.value).toBe('13:00')
  vi.setSystemTime(new Date(2026, 11, 8, 15, 10))
  st.value = status({ soc: 45, outTotal: 100 }) // the next reading
  await nextTick()
  expect(r.returnAt.value).toBe('17:00')
  expect(r.scheduled.value).toBe('14.1')
  scope.stop()
  sch.queue.value = ''
  await nextTick()
})
