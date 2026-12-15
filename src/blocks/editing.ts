// Edit mode: which screen is being changed and its draft. Nothing is kept until «Готово»; «Скасувати» drops the draft.
import { ref } from 'vue'
import { layoutOf, layouts, saveScreen, type Placed, type Screen } from './layout'
import { known } from './registry'

export const editing = ref<Screen | null>(null)
export const draft = ref<Placed[]>([])

export function startEditing(screen: Screen) {
  draft.value = layoutOf(layouts.value, screen, known)
  editing.value = screen
}

/** save: «Готово» keeps the draft; otherwise the screen stays as it was. */
export function stopEditing(save: boolean) {
  if (save && editing.value) saveScreen(editing.value, draft.value)
  editing.value = null
}

/** «Повернути як було»: the screen's default blocks, as before it was ever changed. */
export function resetEditing() {
  if (editing.value) saveScreen(editing.value, undefined)
  editing.value = null
}
