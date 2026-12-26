// Edit mode: which screen is being changed, its draft and the steps made. Nothing is kept until «Готово»; «Скасувати»
// drops the draft, «Крок назад» takes the steps back one by one.
import { computed, ref, shallowRef } from 'vue'
import { activeSkin, defaultsOf, placedOn } from '../skins/skins'
import { layouts, saveScreen, type Placed, type Screen } from './layout'
import { tr } from '../i18n/tr'

/** k tells a block apart while it is edited; it is not saved. At the start it is the index, so nothing is mounted anew. */
export type Draft = Placed & { k: number }
/** skins: the blocks are the skin's own, not the user's. */
type State = { list: Draft[]; skins: boolean }

export const editing = ref<Screen | null>(null)
const now = shallowRef<State>({ list: [], skins: true })
const past = shallowRef<State[]>([])
export const draft = computed(() => now.value.list)
export const canUndo = computed(() => past.value.length > 0)
export const canReset = computed(() => !now.value.skins)
/** The gallery of blocks to add is open. */
export const adding = ref(false)
/** For a screen reader: what has just been done. */
export const said = ref('')
/** The same words twice are told apart by an invisible space, or the second time they are not read. */
export const say = (text: string) => void (said.value = said.value === text ? `${text}\u00a0` : text)

const keyed = (list: Placed[]): Draft[] => list.map((p, k) => ({ ...p, k }))
export const nextKey = () => Math.max(-1, ...draft.value.map((p) => p.k)) + 1

export function startEditing(screen: Screen) {
  now.value = { list: keyed(placedOn(screen)), skins: !layouts.value[screen] }
  past.value = []
  adding.value = false
  said.value = ''
  editing.value = screen
}

/** The places given to a list that had none: not a step. */
export const rebase = (list: Draft[]) => void (now.value = { ...now.value, list })

function step(to: State) {
  past.value = [...past.value, now.value]
  now.value = to
}
/** A step; the same list — none. */
export function change(list: Draft[]) {
  if (list !== draft.value) step({ list, skins: false })
}
export function undo() {
  const was = past.value.at(-1)
  if (!was) return
  past.value = past.value.slice(0, -1)
  now.value = was
  say(tr`Крок назад`)
}
/** «Повернути як було»: the blocks of the skin on screen, a step like any other. */
export function resetEditing() {
  if (!editing.value || !canReset.value) return
  step({ list: keyed(defaultsOf(activeSkin.value, editing.value)), skins: true })
  say(tr`Розкладку повернуто`)
}

/** save: «Готово» keeps what was changed, and right after a reset drops the saved layout: every skin draws its own again. */
export function stopEditing(save: boolean) {
  if (save && editing.value && canUndo.value) saveScreen(editing.value, now.value.skins ? undefined : draft.value.map(({ k: _, ...p }) => p))
  editing.value = null
}
