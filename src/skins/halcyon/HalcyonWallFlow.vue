<script setup lang="ts">
// What the stations give and take, in a line under the headline; when the light is due back is the headline's to say.
import { computed } from 'vue'
import { useWall } from '../../components/wall/useWall'
import { wallFlow } from '../../components/wall/wallWords'

const { home, list } = useWall()
// Without a station on line there is nothing it gives now.
const parts = computed(() => (home.value.stats && home.value.banner.tone !== 'none' ? wallFlow(home.value.stats, home.value.banner.tone, list.value.length) : null))
// With stations known the line keeps its place, empty: the first «Змінити» then gives it the box it is drawn in later.
const known = computed(() => list.value.some((i) => !i.blank))
</script>

<template>
  <p v-if="parts" class="wflow" data-block="wallFlow">
    <template v-for="(p, k) in parts" :key="p.verb">{{ k ? ' · ' : '' }}{{ p.verb }} <b>{{ p.w }}&nbsp;W</b></template>
  </p>
  <p v-else-if="known" class="wflow" data-block="wallFlow"></p>
</template>

<style scoped>
.wflow { min-height: 1.35em; margin: 0; font-size: max(12px, calc(19 * var(--s))); line-height: 1.35; color: var(--text-2); }
b { font-weight: 640; color: var(--text); }
</style>
