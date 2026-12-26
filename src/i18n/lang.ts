// The language of this device, and its dictionary: loaded here, before any module that says something (they all import this
// one). So lists and date formats made once at start are made in the right language, and to change it the page reloads.
import { closed } from '../storage'

export type Lang = 'uk' | 'en' | 'ru'
export type Dict = Record<string, string>

/** Each in its own words, for the one who does not read the others. */
export const LANGS: { id: Lang; name: string }[] = [{ id: 'uk', name: 'Українська' }, { id: 'en', name: 'English' }, { id: 'ru', name: 'Русский' }]
const ours = (l: string | null): l is Lang => LANGS.some((x) => x.id === l)

const KEY = 'smd-lang'
const LOCALES = { uk: 'uk-UA', en: 'en-GB', ru: 'ru-RU' } // en-GB: the clock of 24 hours, as the schedule has it
// The texts of the code are Ukrainian, and so are the keys: Ukrainian needs no dictionary.
const DICTS: Partial<Record<Lang, () => Promise<{ default: Dict }>>> = { en: () => import('./en'), ru: () => import('./ru') }

export let lang: Lang = 'uk'
export let locale = LOCALES.uk
export let dict: Dict = {}

const PATIENCE_MS = 6000
/** The whole site waits here. A dictionary that does not come, or comes empty (GitHub Pages did so once), or hangs on a weak
 *  network leaves all of it in Ukrainian. */
export async function speak(l: Lang, load = async () => (await DICTS[l]?.())?.default ?? {}): Promise<void> {
  const late = () => new Promise<Dict>((r) => setTimeout(r, PATIENCE_MS, {}))
  const d = l === 'uk' ? {} : await Promise.race([load(), late()]).catch((): Dict => ({}))
  lang = Object.keys(d).length ? l : 'uk'
  locale = LOCALES[lang]
  dict = d
}

/** used: the site keeps something here already. Who came before there was a choice reads it in Ukrainian. */
export function pickLang(saved: string | null, used: boolean, browser: readonly string[]): Lang {
  if (ours(saved)) return saved
  return used ? 'uk' : (browser.map((l) => l.split('-')[0]).find(ours) ?? 'en')
}

function chosen(): Lang {
  let saved: string | null = null
  let used = false
  try {
    saved = localStorage.getItem(KEY)
    used = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).some((k) => k?.startsWith('smd-'))
  } catch {} // the storage is closed to the site: every visit is the first
  const l = pickLang(saved, used, navigator.languages ?? ['uk']) // a browser that names none gets the language of the code, not a white page
  try {
    // At once: by the next visit the site has its own keys here, and the device would pass for an old one.
    if (l !== saved) localStorage.setItem(KEY, l)
  } catch {}
  return l
}

/** The page opens anew, in the same place: its lists and formats are made once, at the start. false: the browser does not let
 *  the site keep the choice, and a reload would lose it. The one that is on is stored too: when the dictionary did not come,
 *  another is the stored one. */
export function setLang(l: Lang): boolean {
  try {
    localStorage.setItem(KEY, l)
  } catch {
    return false
  }
  if (l === lang) return true
  if (closed) return false
  location.reload()
  return true
}
await speak(chosen())
