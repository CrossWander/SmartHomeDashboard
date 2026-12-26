import { afterEach, describe, expect, test, vi } from 'vitest'
import { dict, lang, locale, speak, type Dict } from './lang'
import en from './en'
import ru from './ru'
import { scan, scanSource, type Found } from './scan'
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

describe('every text goes through the language layer', () => {
  const of = (file: string, src: string) => {
    const f: Found = { keys: new Map(), plurals: new Map(), bare: [], shownKeys: [] }
    scanSource(file, src, f)
    return { keys: [...f.keys], plurals: [...f.plurals], bare: f.bare }
  }
  test('the scan finds what is said, in the code and in a template, and what goes round', () => {
    expect(of('a.ts', '// Коментар\nconst a = tr`Заряд ${b ? tr`так` : c} %`\nconst d = plural(n, \'день|дні|днів\')')).toEqual({
      keys: [['Заряд {0} %', 'a.ts:2'], ['так', 'a.ts:2']], plurals: [['день|дні|днів', 'a.ts:3']], bare: [],
    })
    expect(of('a.ts', "const a = 'Так'\nconst b = `Ні ${c}`\nconst d = /год/").bare).toEqual(["a.ts:1 'Так'", 'a.ts:2 `Ні ${', 'a.ts:3 /год/'])
    const vue = '<template>\n  <!-- Коментар -->\n  <p title="Назва" :class="{ a: b === \'Ні\' }">Текст {{ tr`Вхід¦розетка` }}</p>\n</template>'
    expect(of('a.vue', vue)).toEqual({ keys: [['Вхід¦розетка', 'a.vue:3']], plurals: [], bare: ['a.vue:3 Назва', "a.vue:3 'Ні'", 'a.vue:3 Текст'] })
  })
  test('nothing on the site goes round it', () => expect(scan().bare).toEqual([]))
  // «Вхід» and «Вихід» may be one word in another language: keyed by it, Vue would lose one of the two rows.
  test('no list is keyed by a text it shows', () => {
    const f: Found = { keys: new Map(), plurals: new Map(), bare: [], shownKeys: [] }
    scanSource('a.vue', '<template>\n  <p v-for="r in rows" :key="r.k"><b>{{ r.k }}</b></p>\n  <p v-for="(r, i) in rows" :key="i">{{ r.k }}</p>\n</template>', f)
    expect(f.shownKeys).toEqual(['a.vue:2 r.k'])
    expect(scan().shownKeys).toEqual([])
  })
})

describe.each([['en', en, /[\u0400-\u04ff]/, 2], ['ru', ru, /[іїєґІЇЄҐ]/, 3]] as const)('the dictionary %s', (_, d: Dict, foreign, forms) => {
  const { keys, plurals } = scan()
  const texts = Object.entries(d).filter(([k]) => !plurals.has(k))
  const wrong = (bad: (key: string, said: string) => boolean) => texts.filter(([k, v]) => bad(k, v))
  test('has every text of the site, and none that is gone', () => {
    const all = new Map([...keys, ...plurals])
    expect([...all].filter(([k]) => !(k in d)).map(([k, at]) => `${at} ${k}`)).toEqual([])
    expect(Object.keys(d).filter((k) => !all.has(k))).toEqual([])
  })
  test('puts in what the text puts in, and joins as many parts', () => {
    const inserts = (s: string) => [...new Set(s.match(/\{\d+\}/g))].sort().join()
    expect(wrong((k, v) => inserts(k) !== inserts(v))).toEqual([])
    expect(wrong((k, v) => k.split(' · ').length !== v.split(' · ').length)).toEqual([])
    expect(wrong((k, v) => k.match(/^\s*/)![0] !== v.match(/^\s*/)![0] || k.match(/\s*$/)![0] !== v.match(/\s*$/)![0] || !v)).toEqual([])
  })
  test('is in its own language, with no note to the translator', () => {
    expect(Object.entries(d).filter(([, v]) => foreign.test(v) || v.includes('¦'))).toEqual([])
  })
  test('has the forms of a number', () => {
    expect([...plurals.keys()].filter((k) => d[k]?.split('|').length !== forms)).toEqual([])
  })
})
