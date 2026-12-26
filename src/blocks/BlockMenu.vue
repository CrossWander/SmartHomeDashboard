<script setup lang="ts">
// What can be done with one block: its ready sizes, how it is shown, its station, its place, away. It opens beside the
// block (over it where there is no room) and stays there while the block is changed, so an arrow can be pressed again and
// again. Esc or a press beside it closes it.
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import type { OptionKey, Width } from './layout'
import OptionMenu from './OptionMenu.vue'
import type { BlockOption } from './registry'
import { tr } from '../i18n/tr'

export type SizeChoice = { title: string; w: Width; h?: number; size?: string; on: boolean }
const props = defineProps<{
  title: string
  /** None on a phone: every block is as wide as the screen. */
  sizes: SizeChoice[]
  options?: (BlockOption & { value: string })[]
  /** The stations to pick from; none — the block has no station setting here. */
  stations?: { id: string; name: string }[]
  station?: string
  /** Cells to the left and right too, not only its turn. */
  across: boolean
  /** The block, in the window. */
  at: { left: number; top: number; right: number; bottom: number; width: number; height: number }
}>()
/** close: back — the focus is to go back to the block; not so when it has gone elsewhere by itself. */
const emit = defineEmits<{ size: [s: SizeChoice]; option: [key: OptionKey, id: string]; station: [id: string | undefined]; step: [dx: number, dy: number]; remove: []; close: [back: boolean] }>()

const PICTURE = [[13, 11], [22, 13], [28, 19]] // px: «Малий», «Середній», «Великий»
const picture = (title: string) => {
  const [w, h] = PICTURE[[tr`Малий`, tr`Середній`, tr`Великий`].indexOf(title)]
  return { width: `${w}px`, height: `${h}px` }
}

const menu = ref<HTMLElement>()
const place = ref<Record<string, string>>({ visibility: 'hidden' })
const GAP = 14 // px between the menu and the block
const EDGE = 14 // px left between the menu and the window
const BAR = 76 // px at the window's top the bar of edit mode takes
onMounted(async () => {
  window.addEventListener('keydown', onKey)
  const { width, height } = menu.value!.getBoundingClientRect()
  const { left, right, top } = props.at
  const wide = document.documentElement.clientWidth - EDGE
  const beside = right + GAP + width <= wide ? right + GAP : left - GAP - width >= EDGE ? left - GAP - width : null
  // Over the block: under its head, which says what it is.
  const x = beside ?? Math.max(EDGE, Math.min((left + right - width) / 2, wide - width))
  const y = beside === null ? top + 64 : top - 4
  place.value = { left: `${x}px`, top: `${Math.max(Math.min(BAR, innerHeight - EDGE - height), Math.min(y, innerHeight - EDGE - height), EDGE)}px` }
  await nextTick()
  menu.value?.querySelector<HTMLElement>('button, select')?.focus({ preventScroll: true })
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))

function onKey(e: KeyboardEvent) {
  // The list of a choice, open over the menu, is closed by the browser: the menu stays.
  if (e.key !== 'Escape' || ('showPopover' in HTMLElement.prototype && menu.value?.querySelector(':popover-open'))) return
  e.preventDefault()
  emit('close', true)
}
const onLeave = (e: FocusEvent) => e.relatedTarget && !menu.value?.contains(e.relatedTarget as Node) && emit('close', false)
// Only a press that began beside the menu: the click of the tap that has just opened it lands here too.
const down = ref(false)
const onStation = (e: Event) => emit('station', (e.target as HTMLSelectElement).value || undefined)
</script>

<template>
  <div class="away" @pointerdown="down = true" @click="down && emit('close', true)" />
  <div ref="menu" class="bmenu" role="dialog" :aria-label="title" :style="place" @focusout="onLeave">
    <h3>{{ title }}</h3>
    <div v-if="sizes.length" class="sizes" role="group" :aria-label="tr`Розмір`">
      <button v-for="(s, i) in sizes" :key="i" type="button" :aria-pressed="s.on" @click="emit('size', s)">
        <span class="pic" aria-hidden="true"><i :style="picture(s.title)" /></span>{{ s.title }}
      </button>
    </div>
    <div v-for="o in options" :key="o.key" class="row">
      <OptionMenu :title="o.title" :of="title" :values="o.values" :value="o.value" @pick="(id) => emit('option', o.key, id)" />
    </div>
    <label v-if="stations" class="row">
      {{ tr`Станція` }}
      <select :value="station ?? ''" @change="onStation">
        <option value="">{{ tr`Поточна` }}</option>
        <option v-for="s in stations" :key="s.id" :value="s.id">{{ s.name }}</option>
      </select>
    </label>
    <div class="row" role="group" :aria-label="tr`Місце`">
      <span aria-hidden="true">{{ tr`Місце` }}</span>
      <span class="arrows">
        <button v-if="across" type="button" :aria-label="tr`Ліворуч`" @click="emit('step', -1, 0)">←</button>
        <button type="button" :aria-label="tr`Вище`" @click="emit('step', 0, -1)">↑</button>
        <button type="button" :aria-label="tr`Нижче`" @click="emit('step', 0, 1)">↓</button>
        <button v-if="across" type="button" :aria-label="tr`Праворуч`" @click="emit('step', 1, 0)">→</button>
      </span>
    </div>
    <button type="button" class="row bad" @click="emit('remove')">{{ tr`Прибрати` }}</button>
  </div>
</template>

<style scoped>
.away { position: fixed; inset: 0; z-index: 7; }
.bmenu { position: fixed; z-index: 9; width: 284px; max-height: calc(100dvh - 28px); overflow-y: auto; padding: 12px; border-radius: 22px; background: var(--surface-solid); border: 1px solid var(--line-2); box-shadow: 0 24px 60px rgb(0 0 0 / 45%); }
h3 { margin: 2px 6px 10px; font-size: 13px; font-weight: 600; color: var(--muted); }
.sizes { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 4px; padding: 4px; margin-bottom: 8px; border-radius: 16px; background: var(--raised-solid); }
.sizes button { display: flex; flex-direction: column; align-items: center; gap: 7px; min-width: 0; padding: 10px 2px 8px; border-radius: 13px; background: transparent; color: var(--text-2); font-size: 12.5px; }
.sizes button[aria-pressed='true'] { background: var(--accent); color: var(--ink); }
.pic { display: grid; place-items: center; height: 20px; }
.pic i { border: 2px solid currentColor; border-radius: 4px; }
.row { display: flex; align-items: center; justify-content: space-between; gap: 10px; width: 100%; min-height: 44px; padding: 0 8px; border-top: 1px solid var(--line); font-size: 14.5px; }
.sizes + .row, h3 + .row { border-top: 0; }
.arrows { display: flex; gap: 4px; margin: 4px 0; }
.arrows button { width: 40px; min-height: 40px; padding: 0; border-radius: 10px; background: var(--raised-solid); color: var(--text); }
.bad { border-width: 1px 0 0; border-style: solid; border-color: var(--line); border-radius: 0; background: transparent; color: var(--err); font-weight: 400; }
select { min-height: 40px; min-width: 0; max-width: 70%; padding: 0 8px; border-radius: 10px; border: 1px solid var(--line-2); background: var(--bg); color: var(--text); font-size: 14px; }
@media (max-width: 600px) { .bmenu { width: min(300px, calc(100vw - 28px)); } .arrows button { width: 48px; } }
</style>
