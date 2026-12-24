// How the site looks: the skin, its palette, light or dark, and the colours the user changed in a palette. Kept on this
// device only (smd-look): neither the account nor the settings link carries it, a phone, a computer and the wall may want
// different ones. index.html sets it before the first paint; the old smd-theme is read until a look is stored.
import { ref, watch } from 'vue'

export type SkinId = 'classic' | 'halcyon'
export const PALETTE_IDS = ['modern', 'night', 'mono', 'mission', 'tactile', 'dot', 'minimal', 'condensed', 'glass', 'monochrome', 'porcelain'] as const
export type PaletteId = (typeof PALETTE_IDS)[number]
/** What a colour says: the accent, power on, no power, an alarm, what comes in. */
export const ROLES = ['accent', 'ok', 'warn', 'err', 'info'] as const
export type Role = (typeof ROLES)[number]
export const THEMES = [
  { id: 'light', label: 'Світла' },
  { id: 'dark', label: 'Темна' },
  { id: 'system', label: 'Як у системі' },
] as const
export type Theme = (typeof THEMES)[number]['id']
export type Edits = Partial<Record<Role, string>>
export type Look = { skin: SkinId; palette: PaletteId; mode: Theme; colors: Partial<Record<PaletteId, Edits>> }

export const DEFAULT_LOOK: Look = { skin: 'classic', palette: 'modern', mode: 'system', colors: {} }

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
/** The mode on screen now. */
export const shown = ref<'light' | 'dark'>('dark')

const systemLight = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: light)') : null
function apply() {
  shown.value = shownOf(look.value, !!systemLight?.matches)
  if (typeof document === 'undefined') return // the tests render without a page
  const root = document.documentElement
  Object.assign(root.dataset, { theme: shown.value, skin: look.value.skin, palette: look.value.palette })
  // The browser's bar on a phone takes the page's background; a frame later, when the dev server has put the styles in.
  requestAnimationFrame(() =>
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(root).getPropertyValue('--bg').trim()),
  )
}
apply()
systemLight?.addEventListener('change', apply)
watch(look, (v) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(v))
  } catch {
    // not kept, but shown now
  }
  apply()
})
