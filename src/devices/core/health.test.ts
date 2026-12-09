import { describe, expect, test } from 'vitest'
import { healthOf } from './health'
import { decodeSettings, type Status } from '../fossibot/protocol'
import { regsFrom, status } from '../fossibot/fixtures'

const now = new Date(2026, 10, 30, 12, 30).getTime()
const discharging = (fields: Partial<Status>) => status({ soc: 41, outTotal: 420, minutesLeft: 91, ...fields })
const limits = decodeSettings(regsFrom({ 66: 200, 67: 1000 })) // discharge limit 20 %

describe('healthOf', () => {
  test('nothing received and not connected', () => {
    expect(healthOf('idle', null, null, now)).toMatchObject({ level: 'idle', word: 'Не підключено' })
    expect(healthOf('connected', null, null, now)).toMatchObject({ level: 'idle', word: 'Підключено' }) // first frame not in yet
  })

  test('old data while the link is down says how old it is', () => {
    const h = healthOf('reconnecting', discharging({}), null, now, now - 5 * 60_000)
    expect(h).toMatchObject({ level: 'offline', word: 'Немає зв’язку' })
    expect(h.reason).toMatch(/5 хв/)
  })

  test('at 100 % still taking power, the BMS evening out the cells: said so, not «Заряджається»', () => {
    const s = status({ soc: 100, gridHz: 50, acIn: 112, inTotal: 112, minutesToFull: 1, balancing: true })
    expect(healthOf('connected', s, null, now)).toEqual({ level: 'charging', word: 'Вирівнює комірки', reason: '' })
  })

  test('less than an hour left needs attention', () => {
    expect(healthOf('connected', discharging({ minutesLeft: 45 }), null, now)).toEqual({
      level: 'warn',
      word: 'Потребує уваги',
      reason: 'Сяде менш ніж за годину',
    })
  })

  test('charge close to the discharge limit needs attention (limit 10 % when settings are unknown)', () => {
    expect(healthOf('connected', discharging({ soc: 18, minutesLeft: 100 }), null, now).reason).toBe(
      'Заряд 18 % — близько до порогу розряду 10 %',
    )
    expect(healthOf('connected', discharging({ soc: 30, minutesLeft: 100 }), limits, now).level).toBe('warn')
    expect(healthOf('connected', discharging({ soc: 31, minutesLeft: 100 }), limits, now).level).toBe('ok')
  })

  test('sockets shut at the discharge limit need attention, not "Працює"', () => {
    expect(healthOf('connected', status({ soc: 9 }), null, now)).toEqual({
      level: 'warn',
      word: 'Потребує уваги',
      reason: 'Заряд на порозі розряду — розетки можуть бути вимкнені',
    })
    expect(healthOf('connected', status({ soc: 15 }), null, now).reason).toBe('Заряд 15 % — близько до порогу розряду 10 %')
    expect(healthOf('connected', status({ soc: 9, inTotal: 500, minutesToFull: 90 }), null, now).level).toBe('charging')
  })

  test('not lasting until the scheduled power return needs attention, as in the mockup', () => {
    const s = discharging({ minutesLeft: 170 })
    expect(healthOf('connected', s, null, now, null, new Date(now + 210 * 60_000))).toEqual({
      level: 'warn',
      word: 'Потребує уваги',
      reason: 'Станції не вистачить до світла за графіком ~16:00', // the time: the detail mode does not show it elsewhere
    })
    expect(healthOf('connected', s, null, now, null, new Date(now + 100 * 60_000)).level).toBe('ok')
  })

  test('with the grid on the scheduled power return is not judged: the light is already here', () => {
    const s = discharging({ minutesLeft: 170, gridHz: 50, acIn: 100, inTotal: 100 })
    expect(healthOf('connected', s, null, now, null, new Date(now + 210 * 60_000)).level).toBe('ok')
  })

  test('the word follows the link state', () => {
    expect(healthOf('connecting', null, null, now).word).toBe('Підключення…')
    expect(healthOf('reconnecting', null, null, now).word).toBe('Перепідключення…')
    // A deliberate disconnect is not a lost link.
    expect(healthOf('idle', discharging({}), null, now, now - 60_000)).toMatchObject({ level: 'idle', word: 'Не підключено' })
  })

  test('a fault of the station comes first, also while charging: the first one, and how many more', () => {
    const charging = status({ soc: 41, inTotal: 1100, outTotal: 150, minutesToFull: 70, faults: ['Розетки перевантажені — вимкніть частину приладів'] })
    expect(healthOf('connected', charging, null, now)).toEqual({ level: 'warn', word: 'Потребує уваги', reason: 'Розетки перевантажені — вимкніть частину приладів' })
    expect(healthOf('connected', discharging({ minutesLeft: 45, faults: ['Перша', 'Друга', 'Третя'] }), null, now).reason).toBe('Перша · і ще 2')
  })

  test('charging, discharging normally and standing by', () => {
    const charging = status({ soc: 41, inTotal: 1100, outTotal: 150, minutesToFull: 70 })
    expect(healthOf('connected', charging, null, now)).toMatchObject({ level: 'charging', word: 'Заряджається' })
    expect(healthOf('connected', discharging({}), null, now)).toMatchObject({ level: 'ok', word: 'Працює від батареї' })
    expect(healthOf('connected', status({ soc: 100 }), null, now)).toMatchObject({ level: 'ok', word: 'Працює' })
  })
})
