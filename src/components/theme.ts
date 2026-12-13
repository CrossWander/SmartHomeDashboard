// Light or dark colours, or as the system says. Kept on this device only (smd-theme): neither the account nor the
// settings link carries it, a phone and a computer may want different ones. index.html sets it before the first paint.
import { ref, watch } from 'vue'

export const THEMES = [
  { id: 'light', label: 'Світла' },
  { id: 'dark', label: 'Темна' },
  { id: 'system', label: 'Як у системі' },
] as const
export type Theme = (typeof THEMES)[number]['id']

const KEY = 'smd-theme'
function read(): Theme {
  try {
    const v = localStorage.getItem(KEY)
    return THEMES.some((t) => t.id === v) ? (v as Theme) : 'system'
  } catch {
    return 'system'
  }
}

export const theme = ref<Theme>(read())
/** The colours on screen now: the button in the top bar draws the other one. */
export const shown = ref<'light' | 'dark'>('dark')

const systemLight = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: light)') : null
function apply() {
  shown.value = theme.value === 'system' ? (systemLight?.matches ? 'light' : 'dark') : theme.value
  if (typeof document === 'undefined') return // the tests render without a page
  const root = document.documentElement
  root.dataset.theme = shown.value
  // The browser's bar on a phone takes the page's background; a frame later, when the dev server has put the styles in.
  requestAnimationFrame(() =>
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(root).getPropertyValue('--bg').trim()),
  )
}
apply()
systemLight?.addEventListener('change', apply)
watch(theme, (v) => {
  try {
    localStorage.setItem(KEY, v)
  } catch {
    // not kept, but shown now
  }
  apply()
})
