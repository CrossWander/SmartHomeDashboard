// How the site looks: the skin, its palette, light or dark, and the colours the user changed in a palette. Kept on this
// device only (smd-look): neither the account nor the settings link carries it, a phone, a computer and the wall may want
// different ones. index.html sets it before the first paint; the old smd-theme is read until a look is stored.
import { computed, ref, watch } from 'vue'
import { PALETTES, type Font } from './halcyon/palettes'
import { skinVars } from './halcyon/tokens'
import { tr } from '../i18n/tr'

export type SkinId = 'classic' | 'halcyon'
export const PALETTE_IDS = ['modern', 'night', 'mono', 'mission', 'tactile', 'dot', 'minimal', 'condensed', 'glass', 'monochrome', 'porcelain'] as const
export type PaletteId = (typeof PALETTE_IDS)[number]
/** What a colour says: the accent, power on, no power, an alarm, what comes in. */
export const ROLES = ['accent', 'ok', 'warn', 'err', 'info'] as const
export type Role = (typeof ROLES)[number]
export const THEMES = [
  { id: 'light', label: tr`Світла` },
  { id: 'dark', label: tr`Темна` },
  { id: 'system', label: tr`Як у системі` },
] as const
export type Theme = (typeof THEMES)[number]['id']
export type Edits = Partial<Record<Role, string>>
export type Look = { skin: SkinId; palette: PaletteId; mode: Theme; colors: Partial<Record<PaletteId, Edits>> }

export const DEFAULT_LOOK: Look = { skin: 'halcyon', palette: 'modern', mode: 'system', colors: {} }

const oneOf = <T extends string>(all: readonly T[], v: unknown, or: T): T => (all.includes(v as T) ? (v as T) : or)

/** Whatever is stored: a value this build does not know falls back on its own, the rest stay. */
export function readLook(raw: string | null, oldTheme: string | null): Look {
  let o: Record<string, unknown> | null = null
  try {
    o = JSON.parse(raw ?? 'null')
  } catch {
    // broken: as if none
  }
  const colors: Look['colors'] = {}
  for (const p of PALETTE_IDS) {
    const kept = (o?.colors as Record<string, Record<string, unknown>> | undefined)?.[p]
    const edits = ROLES.flatMap((r) => (typeof kept?.[r] === 'string' && /^#[\da-f]{6}$/i.test(kept[r]) ? [[r, kept[r].toLowerCase()]] : []))
    if (edits.length) colors[p] = Object.fromEntries(edits)
  }
  return {
    skin: oneOf(['classic', 'halcyon'], o?.skin, DEFAULT_LOOK.skin),
    palette: oneOf(PALETTE_IDS, o?.palette, DEFAULT_LOOK.palette),
    mode: oneOf(THEMES.map((t) => t.id), o ? o.mode : oldTheme, DEFAULT_LOOK.mode),
    colors,
  }
}

/** Light or dark on screen. Night has no light colours: it is dark whatever is chosen. */
export const shownOf = (l: Look, systemLight: boolean): 'light' | 'dark' =>
  l.skin === 'halcyon' && l.palette === 'night' ? 'dark' : l.mode === 'system' ? (systemLight ? 'light' : 'dark') : l.mode

export const withColor = (l: Look, role: Role, hex: string): Look => ({ ...l, colors: { ...l.colors, [l.palette]: { ...l.colors[l.palette], [role]: hex } } })
/** The palette's own colours again; the other palettes keep their edits. */
export function withoutColors(l: Look): Look {
  const { [l.palette]: _, ...colors } = l.colors
  return { ...l, colors }
}

const KEY = 'smd-look'
function read(): Look {
  try {
    return readLook(localStorage.getItem(KEY), localStorage.getItem('smd-theme'))
  } catch {
    return DEFAULT_LOOK
  }
}

export const look = ref<Look>(read())
const system = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: light)') : null
export const systemLight = ref(!!system?.matches)
system?.addEventListener('change', (e) => (systemLight.value = e.matches))
/** The mode on screen now. */
export const shown = computed(() => shownOf(look.value, systemLight.value))

// A palette's font is fetched when the palette is shown; each falls back to Inter until then, and for good where it has
// no Cyrillic.
const FONTS: Record<NonNullable<Font>, () => Promise<unknown>> = {
  figtree: () => import('@fontsource-variable/figtree/wght.css'),
  'jetbrains-mono': () => import('@fontsource-variable/jetbrains-mono/wght.css'),
  nunito: () => import('@fontsource-variable/nunito/wght.css'),
  doto: () => import('@fontsource-variable/doto/wght.css'),
}

// Both modes' colours of the palette, for index.html to put in place before the first paint.
const VARS = 'smd-look-vars'
function paint(root: HTMLElement) {
  const { skin, palette, colors } = look.value
  const edits = colors[palette] ?? {}
  const both = skin === 'halcyon' ? { light: skinVars(palette, 'light', edits), dark: skinVars(palette, 'dark', edits) } : null
  const vars: Record<string, string> = both?.[shown.value] ?? {}
  // Nothing else sets variables on <html>: what is there and not in the palette is of the look before.
  for (const k of [...root.style]) if (k.startsWith('--') && !(k in vars)) root.style.removeProperty(k)
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v)
  try {
    if (both) localStorage.setItem(VARS, JSON.stringify(both))
    else localStorage.removeItem(VARS)
  } catch {
    // the next visit paints a moment later
  }
  const font = both && PALETTES[palette].font
  if (font) FONTS[font]().catch(() => {}) // no network: Inter
}

function apply() {
  if (typeof document === 'undefined') return // the tests render without a page
  const root = document.documentElement
  Object.assign(root.dataset, { theme: shown.value, skin: look.value.skin, palette: look.value.palette })
  paint(root)
  // The browser's bar on a phone takes the page's background; a frame later, when the dev server has put the styles in.
  requestAnimationFrame(() =>
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(root).getPropertyValue('--bg').trim()),
  )
}
apply()
watch(shown, apply)
watch(look, (v) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(v))
  } catch {
    // not kept, but shown now
  }
  apply()
})
// Changed in another window of the site: taken over here too, or the next press here would write the old look back.
globalThis.addEventListener?.('storage', (e) => {
  if (e.key === KEY) look.value = read()
})
