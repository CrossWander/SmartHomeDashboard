<script setup lang="ts">
// The bar over a block in edit mode: its name, earlier and later, its width, how it is shown, its station, away. Every
// change by a button: dragging by the handle is a shortcut, not the only way, so the handle is hidden from a screen reader.
import type { OptionKey, Width } from './layout'
import OptionMenu from './OptionMenu.vue'
import type { BlockOption } from './registry'

const props = defineProps<{
  title: string
  index: number
  count: number
  widths: Width[]
  width: Width
  /** What else can be picked of the block, with what is picked now. */
  options?: (BlockOption & { value: string })[]
  /** The stations to pick from (id, name); none — the block has no station setting here. */
  stations?: { id: string; name: string }[]
  station?: string
}>()
const emit = defineEmits<{ move: [by: -1 | 1]; width: [w: Width]; option: [key: OptionKey, id: string]; station: [id: string | undefined]; remove: []; grab: [e: PointerEvent] }>()

const WIDTH: Partial<Record<Width, string>> = { 3: '¼ ширини', 4: '⅓ ширини', 6: '½ ширини', 8: '⅔ ширини', 9: '¾ ширини', 12: 'Уся ширина' }
const onStation = (e: Event) => emit('station', (e.target as HTMLSelectElement).value || undefined)
const onWidth = (e: Event) => emit('width', Number((e.target as HTMLSelectElement).value) as Width)
</script>

<template>
  <div class="bar">
    <div class="head">
      <span class="grip" aria-hidden="true" @pointerdown="emit('grab', $event)">⠿</span>
      <b class="name">{{ title }}</b>
    </div>
    <div class="tools">
      <button type="button" class="ghost icon" data-dir="-1" :disabled="index === 0" :aria-label="`Посунути «${title}» раніше`" @click="emit('move', -1)">←</button>
      <button type="button" class="ghost icon" data-dir="1" :disabled="index === props.count - 1" :aria-label="`Посунути «${title}» далі`" @click="emit('move', 1)">→</button>
      <select v-if="widths.length > 1" :value="width" :aria-label="`Ширина «${title}»`" @change="onWidth">
        <option v-for="w in widths" :key="w" :value="w">{{ WIDTH[w] }}</option>
      </select>
      <OptionMenu v-for="o in options" :key="o.key" :title="o.title" :of="title" :values="o.values" :value="o.value" @pick="(id) => emit('option', o.key, id)" />
      <select v-if="stations" :value="station ?? ''" :aria-label="`Станція «${title}»`" @change="onStation">
        <option value="">Поточна</option>
        <option v-for="s in stations" :key="s.id" :value="s.id">{{ s.name }}</option>
      </select>
      <button type="button" class="ghost icon" :aria-label="`Прибрати «${title}»`" @click="emit('remove')">✕</button>
    </div>
  </div>
</template>

<style scoped>
.bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 10px; margin-bottom: 8px; padding: 6px; border-radius: 12px; background: var(--raised); border: 1px solid var(--line-2); }
.head { display: flex; align-items: center; gap: 2px; min-width: 0; }
.name { font-size: 14px; min-width: 0; overflow-wrap: anywhere; }
/* Only the handle takes the touch from the page: elsewhere a finger still scrolls. */
.grip { display: grid; place-items: center; flex: none; width: 32px; height: 44px; border-radius: 8px; font-size: 18px; color: var(--muted); cursor: grab; touch-action: none; user-select: none; -webkit-user-select: none; }
.grip:active { cursor: grabbing; }
.tools { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.icon { min-width: 44px; padding: 0; }
select { min-height: 44px; max-width: 100%; padding: 0 8px; border-radius: 10px; border: 1px solid var(--line-2); background: var(--bg); color: var(--text); font-size: 14px; }
</style>
