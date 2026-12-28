<script setup lang="ts">
// Halcyon's headline of the wall (mockups wall-off-1280.png, wall-on-1280.png): what the house runs on, is there light and
// for how long, and when that changes.
import { computed } from 'vue'
import { useHouseForecast } from '../../components/useHouseForecast'
import { useWall } from '../../components/wall/useWall'
import { wallHead } from '../../components/wall/wallWords'
import { returnIsScheduled } from '../../devices/core/powerReturn'

const { list, stations } = useWall()
const { f } = useHouseForecast(() => stations.value)
const say = computed(() => wallHead({ list: list.value, days: f.value.days, scheduled: returnIsScheduled(list.value[0].now) }))
</script>

<template>
  <div class="whead" :class="say.tone" data-block="wallHeadline">
    <p v-if="say.badge" class="badge"><i aria-hidden="true"></i>{{ say.badge }}</p>
    <h1>{{ say.title }} <span v-if="say.long">{{ say.long }}</span></h1>
    <p v-if="say.next" class="next">{{ say.next.before }}<b>{{ say.next.time }}</b>{{ say.next.after }}</p>
    <p v-if="say.text" class="next">{{ say.text }}</p>
  </div>
</template>

<style scoped>
/* --u, --s: the wall's units (WallView). */
.whead { --c: var(--text); --ground: var(--raised-solid); }
.off { --c: var(--warn); --ground: var(--warn-bg); }
.on { --c: var(--ok); --ground: var(--ok-bg); }
.badge { display: inline-flex; align-items: center; gap: 0.75em; margin: 0 0 calc(14 * var(--u)); padding: 0.45em 0.9em; border-radius: 99px; background: var(--ground); color: var(--c); font-size: max(12px, calc(16 * var(--s))); font-weight: 620; line-height: 1.3; }
.badge i { width: 0.55em; height: 0.55em; border-radius: 50%; background: currentColor; box-shadow: 0 0 0 0.3em color-mix(in srgb, currentColor 22%, transparent); margin-left: 0.2em; }
h1 { margin: 0 0 calc(12 * var(--u)); font-family: var(--font); font-size: calc(72 * var(--u)); font-weight: 660; line-height: 1; letter-spacing: -0.03em; color: var(--c); }
h1 span, .off h1 { color: var(--text); } /* brown when large: the badge has the colour */
h1 span { display: block; }
.none h1 { font-size: calc(44 * var(--u)); line-height: 1.1; }
.next { margin: 0; font-size: max(13px, calc(24 * var(--s))); line-height: 1.35; color: var(--text-2); }
.next b { font-weight: 640; color: var(--text); }
</style>
