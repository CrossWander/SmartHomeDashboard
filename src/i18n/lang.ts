// The language of this device, and its dictionary: loaded here, before any module that says something (they all import this
// one). So lists and date formats made once at start are made in the right language, and to change it the page reloads.
export type Lang = 'uk' | 'en' | 'ru'
export type Dict = Record<string, string>

const KEY = 'smd-lang'
const LOCALES = { uk: 'uk-UA', en: 'en-GB', ru: 'ru-RU' } // en-GB: the clock of 24 hours, as the schedule has it
// The texts of the code are Ukrainian, and so are the keys: Ukrainian needs no dictionary.
const DICTS: Partial<Record<Lang, () => Promise<{ default: Dict }>>> = { en: () => import('./en'), ru: () => import('./ru') }

export let lang: Lang = 'uk'
export let locale = LOCALES.uk
export let dict: Dict = {}

/** A dictionary that does not come, or comes empty (GitHub Pages did so once), leaves all of it in Ukrainian. */
export async function speak(l: Lang, load = async () => (await DICTS[l]?.())?.default ?? {}): Promise<void> {
  const d = l === 'uk' ? {} : await load().catch((): Dict => ({}))
  lang = Object.keys(d).length ? l : 'uk'
  locale = LOCALES[lang]
  dict = d
}

function chosen(): Lang {
  try {
    const l = localStorage.getItem(KEY)
    return l === 'en' || l === 'ru' ? l : 'uk'
  } catch {
    return 'uk' // the storage is closed to the site
  }
}
await speak(chosen())
