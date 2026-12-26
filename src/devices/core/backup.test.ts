import { beforeEach, expect, test, vi } from 'vitest'
import { makeBackup, parseBackup, restoreBackup } from './backup'

// The stored days stand in for IndexedDB; history.test.ts checks dumpDays and replaceDays against it.
const days = vi.hoisted(() => new Map<string, unknown>())
const failWrite = vi.hoisted(() => ({ on: false }))
vi.mock('./history', async (importOriginal) => ({
  isPoint: (await importOriginal<typeof import('./history')>()).isPoint,
  dumpDays: async () => Object.fromEntries(days),
  replaceDays: async (d: Record<string, unknown>) => {
    if (failWrite.on) throw new DOMException('QuotaExceededError')
    days.clear()
    for (const [k, v] of Object.entries(d)) days.set(k, v)
  },
}))

let saved: Record<string, string>
beforeEach(() => {
  saved = {}
  days.clear()
  failWrite.on = false
  vi.stubGlobal('localStorage', {
    get length() {
      return Object.keys(saved).length
    },
    key: (i: number) => Object.keys(saved)[i] ?? null,
    getItem: (k: string) => saved[k] ?? null,
    setItem: (k: string, v: string) => (saved[k] = v),
    removeItem: (k: string) => delete saved[k],
  })
})

test('the account bookkeeping of this device stays out of a backup, and a file with it is not this site’s', async () => {
  saved = { 'smd-queue': '14.1', 'smd-cloud-on': '1', 'smd-cloud-sent': '{}' }
  expect((await makeBackup(1000)).local).toEqual({ 'smd-queue': '14.1' })
  const file = { app: 'SmartHomeDashboard', saved: 1, local: { 'smd-queue': '1', 'smd-cloud-sent': '{}' }, days: {} }
  expect(parseBackup(JSON.stringify(file))).toBeNull()
})

// Found in the security review: the file could hand the bot key out, or a crafted one point the notifications at a stranger's bot.
test('the Telegram bot key never goes into a backup, and a file cannot set it; this device keeps its own', async () => {
  const mine = '{"token":"1:a","chat":"42","name":"Я"}'
  saved = { 'smd-queue': '14.1', 'smd-telegram': mine }
  expect((await makeBackup(1000)).local).toEqual({ 'smd-queue': '14.1' })
  const file = { app: 'SmartHomeDashboard', saved: 1, local: { 'smd-queue': '3.1', 'smd-telegram': '{"token":"9:x","chat":"666","name":"Я"}' }, days: {} }
  await restoreBackup(parseBackup(JSON.stringify(file))!) // an older file with the key still restores, without it
  expect(saved).toEqual({ 'smd-queue': '3.1', 'smd-telegram': mine })
})

test('which Bluetooth device is the user’s station stays with this browser: its id means nothing in another one', async () => {
  saved = { 'smd-queue': '14.1', 'smd-ble-id:POWER-0084': 'mine' }
  expect((await makeBackup(1000)).local).toEqual({ 'smd-queue': '14.1' })
  const file = { app: 'SmartHomeDashboard', saved: 1, local: { 'smd-queue': '3.1', 'smd-ble-id:POWER-0084': 'elsewhere' }, days: {} }
  await restoreBackup(parseBackup(JSON.stringify(file))!)
  expect(saved).toEqual({ 'smd-queue': '3.1', 'smd-ble-id:POWER-0084': 'mine' })
})

test('a backup holds the site’s own settings and every stored day; restoring puts back exactly them', async () => {
  saved = { 'smd-queue': '14.1', 'smd-stations': '[{"id":"POWER-0084","driver":"fossibot"}]', 'other-site': 'x' }
  days.set('history:POWER-0084:2026-12-09', [{ t: 1, soc: 50, inW: 0, outW: 100 }])
  const b = await makeBackup(1000)
  expect(b).toEqual({
    app: 'SmartHomeDashboard',
    saved: 1000,
    local: { 'smd-queue': '14.1', 'smd-stations': '[{"id":"POWER-0084","driver":"fossibot"}]' },
    days: { 'history:POWER-0084:2026-12-09': [{ t: 1, soc: 50, inW: 0, outW: 100 }] },
  })

  saved['smd-queue'] = '9.9'
  saved['smd-mode'] = 'detail' // set after the backup: gone after restoring it
  days.set('history:B:2026-12-09', [])
  await restoreBackup(parseBackup(JSON.stringify(b))!)
  expect(saved).toEqual({ 'smd-queue': '14.1', 'smd-stations': '[{"id":"POWER-0084","driver":"fossibot"}]', 'other-site': 'x' })
  expect(Object.fromEntries(days)).toEqual(b.days)
})

test('the language goes into a backup; a copy made before there were languages leaves the one of this device', async () => {
  Object.assign(saved, { 'smd-lang': 'en', 'smd-queue': '14.1' })
  const b = await makeBackup(0)
  expect(b.local['smd-lang']).toBe('en')
  delete b.local['smd-lang']
  saved = { 'smd-lang': 'ru', 'smd-mode': 'detail' }
  await restoreBackup(b)
  expect(saved).toEqual({ 'smd-lang': 'ru', 'smd-queue': '14.1' })
  await restoreBackup({ ...b, local: { 'smd-lang': 'en' } })
  expect(saved).toEqual({ 'smd-lang': 'en' })
})

test('a file that is not this site’s backup is turned down', () => {
  const ok = { app: 'SmartHomeDashboard', saved: 1000, local: { 'smd-queue': '14.1' }, days: { 'raw:A:2026-12-09': [] } }
  expect(parseBackup(JSON.stringify(ok))).toEqual(ok)
  for (const bad of [
    '',
    'not json',
    'null',
    '{}',
    JSON.stringify({ ...ok, app: 'Other' }),
    JSON.stringify({ ...ok, saved: '2026-12-09' }),
    JSON.stringify({ ...ok, local: { 'other-site': 'x' } }), // only the site's own keys are written back
    JSON.stringify({ ...ok, local: { 'smd-queue': 14.1 } }),
    JSON.stringify({ ...ok, local: [] }),
    JSON.stringify({ ...ok, days: { 'fossibot-history': [] } }),
    JSON.stringify({ ...ok, days: { 'history:A:2026-12-09': {} } }), // a day is a list of minutes
    JSON.stringify({ ...ok, days: { 'history:A:2026-12-09': [null] } }), // each a minute: it would hide the history for good
    JSON.stringify({ ...ok, days: { 'history:A:2026-12-09': [{ t: 1, soc: '50', inW: 0, outW: 0 }] } }),
    JSON.stringify({ ...ok, days: { 'raw:A:2026-12-09': [{ t: 1 }] } }),
  ])
    expect(parseBackup(bad), bad).toBeNull()
})

test('when the days cannot be written, the settings stay as they were', async () => {
  saved = { 'smd-queue': '9.9' }
  failWrite.on = true
  const b = parseBackup(JSON.stringify({ app: 'SmartHomeDashboard', saved: 1000, local: { 'smd-queue': '14.1' }, days: {} }))!
  await expect(restoreBackup(b)).rejects.toThrow()
  expect(saved).toEqual({ 'smd-queue': '9.9' })
})
