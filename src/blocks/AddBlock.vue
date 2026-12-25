<script setup lang="ts">
// «Додати блок»: the tile at the end of the grid in edit mode (on the wall, in its bar), and the catalog it opens: the
// blocks of this kind of screen, those not on it first.
import { computed } from 'vue'
import { BLOCKS } from './registry'

const props = defineProps<{ on: string[]; screen?: 'grid' | 'wall' }>()
const emit = defineEmits<{ add: [id: string] }>()
const open = defineModel<boolean>('open', { default: false })
const catalog = computed(() => {
  const all = Object.values(BLOCKS).filter((b) => (b.screens ?? ['grid', 'wall']).includes(props.screen ?? 'grid'))
  return [...all.filter((b) => !props.on.includes(b.id)), ...all.filter((b) => props.on.includes(b.id))]
})
function pick(id: string) {
  open.value = false
  emit('add', id)
}
</script>

<template>
  <div class="add">
    <button type="button" class="ghost" :aria-expanded="open" @click="open = !open">+ Додати блок</button>
    <ul v-if="open" class="list" aria-label="Блоки">
      <li v-for="b in catalog" :key="b.id">
        <button type="button" class="ghost item" @click="pick(b.id)">
          <b>{{ b.title }}</b><span>{{ on.includes(b.id) ? `${b.about} · уже є` : b.about }}</span>
        </button>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.add { display: flex; flex-direction: column; align-items: flex-start; gap: 10px; padding: 14px; border-radius: 16px; border: 1px dashed var(--line-2); }
.list { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 8px; width: 100%; margin: 0; padding: 0; list-style: none; }
.item { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; width: 100%; height: 100%; padding: 10px 12px; text-align: left; }
.item b { color: var(--text); font-size: 14px; }
.item span { font-size: 13px; font-weight: 400; color: var(--muted); }
</style>
