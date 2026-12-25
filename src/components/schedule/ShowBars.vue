<script setup lang="ts">
// The day a bar an hour (mockups schedule-shows.png, schedule-sizes.png): as high as the charge, in the colour of the light
// by the schedule. Its number over it: every hour in a wide card, each third in a narrow one.
import { computed } from 'vue'
import { hourCells } from '../scheduleCompact'
import DayFrame from './DayFrame.vue'
import type { ShowProps } from './types'

const props = defineProps<ShowProps>()
const cells = computed(() => hourCells(props.day, props.now))
const named = computed(() => props.size !== 'compact')
// In a narrow card the line at now would cross the number of an hour this near; its tag says the charge there.
const atNow = (t: number) => props.now >= props.day.start && Math.abs(t + 1_800_000 - props.now) < 5_400_000
const say = computed(() => `Заряд: ${cells.value.map((c) => `${c.hour}:00 — ${c.soc === null ? 'немає' : `${c.label} %`}`).join(', ')}.`)
</script>

<template>
  <DayFrame v-bind="props" charged :say="say">
    <i v-for="c in cells" :key="c.t" class="bar" :class="{ off: !c.light[0], fore: c.fore, none: c.soc === null, named }" :style="c.soc === null ? undefined : { height: `${c.soc}%` }" :title="c.title">
      <span v-if="named" :class="{ 'at-now': atNow(c.t) }">{{ c.label }}</span>
    </i>
  </DayFrame>
</template>

<style scoped>
.bar { --c: var(--ok-fill); position: relative; min-height: 2px; margin: 0 1.5px; border-radius: 4px 4px 0 0; background: color-mix(in srgb, var(--c) 85%, transparent); }
.bar.off { --c: var(--warn-fill); }
/* Ahead: pale and dashed, a forecast. */
.bar.fore { border: 1px dashed var(--c); border-radius: 4px; background: color-mix(in srgb, var(--c) 28%, transparent); }
/* No charge to draw: hatched the whole height — grey for the hours nobody recorded, ahead in the colour of the light. */
.bar.none { --h: var(--muted); height: 100%; border: 0; border-radius: 4px; background: none; }
.bar.none::before { content: ''; position: absolute; inset: 0; border-radius: inherit; opacity: 0.35; background: repeating-linear-gradient(135deg, var(--h) 0 2px, transparent 2px 6px); }
.bar.none.fore { --h: var(--c); }
.bar.none.fore::before { opacity: 0.6; }
/* Wider than its bar in a narrow card: over the bars beside it, on a patch in the card's colour. */
span { display: none; position: absolute; z-index: 1; left: 50%; bottom: calc(100% + 1px); transform: translateX(-50%); font-size: 11px; line-height: 14px; font-style: normal; font-weight: 620; color: var(--text); white-space: nowrap; border-radius: 3px; background: color-mix(in srgb, var(--surface-solid) 78%, transparent); }
.fore span { font-weight: 500; color: var(--text-2); }
/* Counted among the bars alone: the bands and the rules beside them in the plot are not hours. */
.bar:nth-child(3n + 1 of .bar) span:not(.at-now) { display: block; }

@container (min-width: 560px) { .bar { margin: 0 3px; } }
@container (min-width: 680px) {
  .bar.named { margin: 0 calc(8% + 1px); }
  .bar.named span { display: block; background: none; }
}
</style>
