<script setup lang="ts">
// The bar over a block in edit mode: its name, earlier and later, its width, its station, away. Every change by a button:
// dragging is a shortcut, not the only way.
import type { Width } from './layout'

const props = defineProps<{
  title: string
  index: number
  count: number
  widths: Width[]
  width: Width
  /** The stations to pick from (id, name); none — the block has no station setting here. */
  stations?: { id: string; name: string }[]
  station?: string
}>()
const emit = defineEmits<{ move: [by: -1 | 1]; width: [w: Width]; station: [id: string | undefined]; remove: [] }>()

const WIDTH: Record<Width, string> = { 1: '¼ ширини', 2: '½ ширини', 3: '¾ ширини', 4: 'Уся ширина' }
const onStation = (e: Event) => emit('station', (e.target as HTMLSelectElement).value || undefined)
const onWidth = (e: Event) => emit('width', Number((e.target as HTMLSelectElement).value) as Width)
</script>

<template>
  <div class="bar">
    <b class="name">{{ title }}</b>
    <div class="tools">
      <button type="button" class="ghost icon" data-dir="-1" :disabled="index === 0" :aria-label="`Посунути «${title}» раніше`" @click="emit('move', -1)">←</button>
      <button type="button" class="ghost icon" data-dir="1" :disabled="index === props.count - 1" :aria-label="`Посунути «${title}» далі`" @click="emit('move', 1)">→</button>
      <select v-if="widths.length > 1" :value="width" :aria-label="`Ширина «${title}»`" @change="onWidth">
        <option v-for="w in widths" :key="w" :value="w">{{ WIDTH[w] }}</option>
      </select>
      <select v-if="stations" :value="station ?? ''" :aria-label="`Станція «${title}»`" @change="onStation">
        <option value="">Поточна</option>
        <option v-for="s in stations" :key="s.id" :value="s.id">{{ s.name }}</option>
      </select>
      <button type="button" class="ghost icon" :aria-label="`Прибрати «${title}»`" @click="emit('remove')">✕</button>
    </div>
  </div>
</template>

<style scoped>
.bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 10px; margin-bottom: 8px; padding: 6px 6px 6px 12px; border-radius: 12px; background: var(--raised); border: 1px solid var(--line-2); }
.name { font-size: 14px; min-width: 0; overflow-wrap: anywhere; }
.tools { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.icon { min-width: 44px; padding: 0; }
select { min-height: 44px; max-width: 100%; padding: 0 8px; border-radius: 10px; border: 1px solid var(--line-2); background: var(--bg); color: var(--text); font-size: 14px; }
</style>
