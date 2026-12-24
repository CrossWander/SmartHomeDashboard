// Light or dark, or as the system says: a part of the look (skins/look.ts), as the pages that only know the theme see it.
import { computed } from 'vue'
import { look, type Theme } from '../skins/look'

export { shown, THEMES } from '../skins/look'
export const theme = computed<Theme>({
  get: () => look.value.mode,
  set: (mode) => (look.value = { ...look.value, mode }),
})
