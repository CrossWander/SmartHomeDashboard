<script setup lang="ts">
// «Додати блок» in the wall's bar, and the catalog it opens: the wall's blocks, those not on it first. A page has the Gallery.
import { computed, ref } from 'vue'
import { BLOCKS } from './registry'
import { tr } from '../i18n/tr'

const props = defineProps<{ on: string[] }>()
const emit = defineEmits<{ add: [id: string] }>()
const open = ref(false)
const catalog = computed(() => {
  const all = Object.values(BLOCKS).filter((b) => (b.screens ?? ['grid', 'wall']).includes('wall'))
  return [...all.filter((b) => !props.on.includes(b.id)), ...all.filter((b) => props.on.includes(b.id))]
})
function pick(id: string) {
  open.value = false
  emit('add', id)
}
</script>

<template>
  <div class="add">
    <button type="button" class="ghost" :aria-expanded="open" @click="open = !open">{{ tr`+ Додати блок` }}</button>
    <ul v-if="open" class="list" :aria-label="tr`Блоки`">
      <li v-for="b in catalog" :key="b.id">
        <button type="button" class="ghost item" @click="pick(b.id)">
          <b>{{ b.title }}</b><span>{{ on.includes(b.id) ? tr`${b.about} · уже є` : b.about }}</span>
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
