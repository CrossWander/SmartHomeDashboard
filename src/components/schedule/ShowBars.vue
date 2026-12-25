<script setup lang="ts">
// The day a bar an hour (mockups schedule-shows.png, schedule-sizes.png): as high as the charge, in the colour of the light
// by the schedule; the outages behind them to the minute.
import { computed } from 'vue'
import { dayPos, hourCells } from '../scheduleCompact'
import type { ShowProps } from './types'

const props = defineProps<ShowProps>()
const cells = computed(() => hourCells(props.day, props.now))
const pos = (t: number) => dayPos(t, props.day.start)
const drawn = computed(() => `${props.day.label} по годинах. ${props.day.outages.map((o) => o.title).join(', ') || 'Відключень немає'}.`)
</script>

<template>
  <div class="day">
    <div class="plot" role="img" :aria-label="drawn">
      <i v-for="o in day.outages" :key="o.from" class="band" :style="{ left: `${pos(o.from)}%`, width: `${pos(o.to) - pos(o.from)}%` }" />
      <i v-for="c in cells" :key="c.t" class="bar" :class="{ off: !c.light[0], fore: c.fore, none: c.soc === null }" :style="c.soc === null ? undefined : { height: `${c.soc}%` }" :title="c.title" />
      <i v-if="limit !== null" class="limit" :style="{ bottom: `${limit}%` }" />
      <i class="now" :style="{ left: `${pos(now)}%` }" />
    </div>
    <div class="axis" aria-hidden="true"><span v-for="h in 8" :key="h" :style="{ gridColumn: (h - 1) * 3 + 1 }">{{ cells[(h - 1) * 3].hour }}</span></div>
  </div>
</template>

<style scoped>
.day { display: flex; flex-direction: column; gap: 4px; margin-top: 8px; }
.plot, .axis { display: grid; grid-template-columns: repeat(24, minmax(0, 1fr)); }
.plot { position: relative; align-items: end; height: 52px; }
.band, .limit, .now { position: absolute; pointer-events: none; }
.band { top: -4px; bottom: 0; border-radius: 6px; background: var(--band); }
.bar { --c: var(--ok-fill); position: relative; min-height: 2px; margin: 0 1.5px; border-radius: 4px 4px 0 0; background: color-mix(in srgb, var(--c) 85%, transparent); }
.bar.off { --c: var(--warn-fill); }
/* Ahead: pale and dashed, a forecast. */
.bar.fore { border: 1px dashed var(--c); border-radius: 4px; background: color-mix(in srgb, var(--c) 28%, transparent); }
/* No charge to draw: hatched the whole height — grey for the hours nobody recorded, ahead in the colour of the light. */
.bar.none { --h: var(--muted); height: 100%; border: 0; border-radius: 4px; opacity: 0.35; background: repeating-linear-gradient(135deg, var(--h) 0 2px, transparent 2px 6px); }
.bar.none.fore { --h: var(--c); opacity: 0.6; }
.limit { left: 0; right: 0; border-top: 1px dashed var(--err-fill); opacity: 0.7; }
.now { top: -8px; bottom: -2px; width: 2px; margin-left: -1px; border-radius: 1px; background: var(--text); }
.axis span { justify-self: center; font-size: 11px; line-height: 14px; color: var(--muted); white-space: nowrap; }
.axis span:nth-child(even) { display: none; }

/* A wide card (ScheduleView is the container): every third hour is named. */
@container (min-width: 560px) {
  .axis span:nth-child(even) { display: inline; }
  .plot { height: 60px; }
  .bar { margin: 0 3px; }
}
</style>
