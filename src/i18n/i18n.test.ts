import { afterEach, describe, expect, test, vi } from 'vitest'
import { dict, lang, locale, speak } from './lang'
import { num, plural, tr } from './tr'

afterEach(async () => {
  vi.unstubAllGlobals()
  await speak('uk')
})
const DAYS = 'день|дні|днів'
const days = (...n: number[]) => n.map((x) => plural(x, DAYS))

describe('Ukrainian: the text of the code is what is said', () => {
  test('with its inserts, spaces of the template made one', () => {
    expect(tr`Заряд ${65} %`).toBe('Заряд 65 %')
    expect(tr`Дніпро, ДнЕМ.
        Поле порожнє`).toBe('Дніпро, ДнЕМ. Поле порожнє')
    expect(tr`${3}\u00a0kWh`).toBe('3\u00a0kWh') // the space that does not break stays
  })
  test('a note for the translator is not said', () => expect(tr`Вхід¦розетка`).toBe('Вхід'))
  test('an insert that looks like a place for one, or a sign of replace(), is said as it is', () => expect(tr`Станція «${'{1} $& $1'}» і ${2}`).toBe('Станція «{1} $& $1» і 2'))
  test('the forms of a number', () => expect(days(0, 1, 2, 4, 5, 11, 12, 21, 22, 111)).toEqual(['днів', 'день', 'дні', 'дні', 'днів', 'днів', 'днів', 'день', 'дні', 'днів']))
  test('a comma in numbers', () => expect([num(3.5), num(3.456, 2), num(65), num(2, 1)]).toEqual(['3,5', '3,46', '65', '2,0']))
})

describe('another language', () => {
  test('says its own text, the inserts in its own order', async () => {
    await speak('en', async () => ({ '{0} з {1}': '{1} has {0}', [DAYS]: 'day|days' }))
    expect([lang, locale]).toEqual(['en', 'en-GB'])
    expect(tr`${2} з ${3}`).toBe('3 has 2')
    expect(days(1, 2, 21)).toEqual(['day', 'days', 'days'])
    expect([num(3.5), num(3.456, 2)]).toEqual(['3.5', '3.46'])
    expect(tr`Немає такого`).toBe('Немає такого') // no translation: in Ukrainian, not a key or nothing
  })
  test('Russian has the comma and three forms', async () => {
    await speak('ru', async () => ({ [DAYS]: 'день|дня|дней' }))
    expect([locale, num(3.5), ...days(1, 2, 5, 11, 21)]).toEqual(['ru-RU', '3,5', 'день', 'дня', 'дней', 'дней', 'день'])
  })
  test('a dictionary that does not come, or comes empty: all in Ukrainian, dates too', async () => {
    for (const load of [async () => Promise.reject(new Error('offline')), async () => ({})]) {
      await speak('en', load)
      expect([lang, locale, dict]).toEqual(['uk', 'uk-UA', {}])
    }
  })
  test('chosen on this device: the dictionary is there before the modules that make their lists and formats at once', async () => {
    const say = async (l: string) => {
      vi.resetModules()
      vi.stubGlobal('localStorage', { getItem: (k: string) => (k === 'smd-lang' ? l : null), setItem: () => {} })
      const { formatDuration } = await import('../devices/core/runway')
      const { when } = await import('../devices/core/scenarios')
      const t = new Date(2026, 10, 28, 22, 32).getTime()
      return [formatDuration(95), formatDuration(40), formatDuration(120), when(t, t + 5 * 86_400_000).split(' ').slice(0, 2).join(' ')]
    }
    expect(await say('en')).toEqual(['1 h 35 min', '40 min', '2 h', '28 November'])
    expect(await say('ru')).toEqual(['1 ч 35 мин', '40 мин', '2 ч', '28 ноября'])
    expect(await say('xx')).toEqual(['1 год 35 хв', '40 хв', '2 год', '28 листопада'])
  })
})
