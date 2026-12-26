<script setup lang="ts">
// The readings as tiles: one panel cut by hairlines, or with show 'tiles' cards of their own, in plain words.
import { computed } from 'vue'
import { detailTiles, type TilesOf } from './detailTiles'

const props = defineProps<TilesOf & { show?: string }>()
const apart = computed(() => props.show === 'tiles')
const tiles = computed(() => detailTiles(props, apart.value))
/** «мережа 0 ·», «сонце 0»: in a narrow card each goes to the next line whole. */
const parts = (sub: string) => sub.split(' · ').map((x, i, all) => (i < all.length - 1 ? `${x} ·` : x))
</script>

<template>
  <div class="panel" :class="{ apart, old: stale }">
    <div class="tiles">
      <div v-for="(t, i) in tiles" :key="i" class="tile" :class="{ card: apart }">
        <div class="t-label">{{ t.label }}</div>
        <div class="t-value" :class="{ warn: t.warn, warm: t.warm }">{{ t.value }}</div>
        <div v-if="apart" class="t-sub"><template v-for="(x, k) in parts(t.sub)" :key="k"><span>{{ x }}</span>{{ ' ' }}</template></div>
        <div v-else class="t-sub">{{ t.sub }}</div>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* Hairlines between tiles: each tile draws its own left and top line; the outer edge clips them off the first row and column. */
/* 6 in a row as in the mockup, 3 or 2 on narrower screens: rows are always full. */
.tiles { display: grid; grid-template-columns: repeat(2, 1fr); border: 1px solid var(--line); border-radius: 16px; background: var(--surface); overflow: hidden; }
.tile { min-width: 0; padding: 14px 16px; margin: -1px 0 0 -1px; border-left: 1px solid var(--line); border-top: 1px solid var(--line); }
.t-label, .t-sub { font-size: 12px; color: var(--muted); }
.t-value { font-family: var(--display); font-size: 22px; font-weight: 700; }
.t-value.warn, .t-value.warm { color: var(--warn); }
@media (min-width: 600px) { .tiles { grid-template-columns: repeat(3, 1fr); } }
@media (min-width: 1070px) { .tiles { grid-template-columns: repeat(6, 1fr); } }

/* Cards of their own, laid out by the width of the block. */
.apart { container-type: inline-size; }
.apart .tiles { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; border: 0; border-radius: 0; background: none; overflow: visible; }
.apart .tile { display: flex; flex-direction: column; gap: 3px; margin: 0; border: 1px solid var(--line); border-radius: min(18px, var(--radius-card)); text-wrap: balance; }
.apart .t-value { font-weight: 650; letter-spacing: -0.02em; }
.apart.old .t-value { color: var(--muted); }
.t-sub span { display: inline-block; }
@container (max-width: 400px) { .apart .tiles { gap: 12px; } }
@container (min-width: 480px) { .apart .tiles { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@container (min-width: 960px) { .apart .tiles { grid-template-columns: repeat(6, minmax(0, 1fr)); } }
</style>
