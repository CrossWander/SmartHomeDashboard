// What the site says goes through here. The Ukrainian text stays in the code and is the key of its translations (en.ts,
// ru.ts); i18n.test.ts tells which are missing.
import { dict, lang, locale } from './lang'

/** The key of a text: its inserts as {0}, {1}…; a template broken over lines is one line. */
export const keyFrom = (parts: readonly string[]) => parts.reduce((a, p, i) => `${a}{${i - 1}}${p}`).replace(/[ \t\r\n]+/g, ' ')
const keys = new WeakMap<TemplateStringsArray, string>()
function keyOf(parts: TemplateStringsArray): string {
  let key = keys.get(parts)
  if (key === undefined) keys.set(parts, (key = keyFrom(parts)))
  return key
}

/**
 * tr`Заряд ${soc} %`: a whole phrase, never a piece of one: another language puts its words in another order. One word with
 * two meanings gets a note, which is not said: tr`Вхід¦розетка`.
 */
export function tr(parts: TemplateStringsArray, ...values: unknown[]): string {
  const key = keyOf(parts)
  const text = dict[key] ?? key.split('¦')[0]
  return values.length ? text.replace(/\{(\d+)\}/g, (_, i) => String(values[i])) : text
}

const rules: Record<string, Intl.PluralRules> = {}
/** The word for a number, without the number: plural(5, 'день|дні|днів'). In English two forms, in Russian three. */
export function plural(n: number, forms: string): string {
  const words = (dict[forms] ?? forms).split('|')
  const r = (rules[locale] ??= new Intl.PluralRules(locale)).select(n)
  return (r === 'one' ? words[0] : r === 'few' ? words[1] : undefined) ?? words[words.length - 1]
}

/** A number as it is or with so many digits: with a comma, in English with a dot. */
export function num(v: number, digits?: number): string {
  const s = digits === undefined ? String(v) : v.toFixed(digits)
  return lang === 'en' ? s : s.replace('.', ',')
}
