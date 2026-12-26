<script setup lang="ts">
// What the colours of the picture mean, and of «факт» under it. Only what is drawn.
import { computed } from 'vue'
import type { LegendKey } from './types'
import { tr } from '../../i18n/tr'

/** offPlan: the hours drawn are not all the schedule's. */
const props = defineProps<{ keys: LegendKey[]; limit: number | null; offPlan: boolean }>()
const PLAN: LegendKey[] = ['on', 'off', 'band']
const TEXT: Record<Exclude<LegendKey, 'limit'>, string> = {
  on: tr`світло`,
  off: tr`без світла`,
  unknown: tr`невідомо, чи буде світло`,
  band: tr`без світла`,
  charge: tr`заряд`,
  fore: tr`прогноз`,
  foreLine: tr`прогноз`,
  none: tr`немає даних про заряд`,
  factOff: tr`станції бачили: світла немає`,
  factOn: tr`світло було`,
  factUnseen: tr`немає даних від станції`,
}
const rows = computed(() => props.keys.map((k) => ({ k, text: k === 'limit' ? tr`межа ${props.limit} %` : PLAN.includes(k) && !props.offPlan ? tr`${TEXT[k]} за графіком` : TEXT[k] })))
</script>

<template>
  <ul>
    <li v-for="r in rows" :key="r.k"><i :class="r.k" aria-hidden="true" />{{ r.text }}</li>
  </ul>
</template>

<style scoped>
ul { display: flex; flex-wrap: wrap; gap: 6px 16px; margin: 0; padding: 0; list-style: none; font-size: 13px; color: var(--muted); }
li { display: inline-flex; align-items: center; gap: 6px; }
i { flex: none; width: 18px; height: 8px; border-radius: 4px; }
.on { background: color-mix(in srgb, var(--ok-fill) 85%, transparent); }
.off { background: color-mix(in srgb, var(--warn-fill) 85%, transparent); }
.band { height: 12px; border: 1px solid var(--line-2); background: var(--band); }
.charge { height: 3px; background: var(--text); }
.foreLine { height: 0; border-top: 2px dashed var(--accent); border-radius: 0; }
.fore { border: 1px dashed var(--ok-fill); background: color-mix(in srgb, var(--ok-fill) 28%, transparent); }
.none, .unknown { opacity: 0.6; background: repeating-linear-gradient(135deg, var(--muted) 0 2px, transparent 2px 6px); }
.limit { height: 0; border-top: 2px dashed var(--err-fill); border-radius: 0; }
.factOff { background: var(--fact-off, #E8743B); }
.factOn { background: var(--ok-dim); }
.factUnseen { background: repeating-linear-gradient(135deg, #6B717C 0 3px, var(--surface) 3px 7px); }
</style>
