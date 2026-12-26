<script setup lang="ts">
// «Як зараз»: the rows of the site's own card without its width — the light, what the stations saw and the charge under one
// another (mockup schedule-shows.png). In full it is that card itself (ScheduleBlock).
import { computed } from 'vue'
import { hourCells, sayCharge } from '../scheduleCompact'
import DayFrame from './DayFrame.vue'
import FactStrip from './FactStrip.vue'
import LightRow from './LightRow.vue'
import type { ShowProps } from './types'
import { tr } from '../../i18n/tr'

const props = defineProps<ShowProps>()
const cells = computed(() => hourCells(props.day, props.now))
const named = computed(() => props.size !== 'compact')
</script>

<template>
  <DayFrame v-bind="{ ...props, fact: null }" class="rows" :class="{ named }" :style="{ '--rows': fact ? 3 : 2 }" data-grows :gutter="50" :say="sayCharge(cells)">
    <div class="row"><span class="name">{{ tr`Світло` }}</span><LightRow :cells="cells" :now="now" /></div>
    <div v-if="fact" class="row"><span class="name">{{ tr`Факт` }}</span><FactStrip class="fact" :segments="fact.segments" :start="day.start" bare /></div>
    <div class="row">
      <span class="name">{{ tr`Заряд` }}</span>
      <!-- The more charge, the stronger the colour. -->
      <i v-for="c in cells" :key="c.t" class="soc" :class="{ fore: c.fore, none: c.soc === null }" :style="c.soc === null ? undefined : { '--v': `${12 + c.soc * 0.8}%` }" :title="c.title" />
    </div>
    <div v-if="named" class="row numbers">
      <span class="name">%</span>
      <!-- Its own column each: those not shown would let the others slide into theirs. -->
      <b v-for="(c, i) in cells" :key="c.t" :class="{ fore: c.fore }" :style="{ gridColumn: i + 1 }">{{ c.label }}</b>
    </div>
  </DayFrame>
</template>

<style scoped>
/* A taller block: the rows share it. */
.rows { --share: calc(var(--grow, 0px) / var(--rows)); }
.row { position: relative; grid-column: 1 / -1; display: grid; grid-template-columns: subgrid; align-items: center; margin-bottom: 8px; }
.name { position: absolute; right: 100%; width: 50px; font-size: 12px; line-height: 14px; color: var(--text-2); }
.fact { grid-column: 1 / -1; }
.soc { --c: var(--info-fill); height: calc(14px + var(--share)); margin: 0 1px; border-radius: 3px; background: color-mix(in srgb, var(--c) var(--v), transparent); }
.soc.fore { border: 1px dashed color-mix(in srgb, var(--c) 55%, transparent); }
.soc.none { opacity: 0.45; background: repeating-linear-gradient(135deg, var(--muted) 0 2px, transparent 2px 6px); }
/* The numbers stand under the line at now, not across it: a number under each third hour, on a phone each sixth. */
.rows.named { --now-end: 20px; }
.numbers { margin: -4px 0 0; }
b { display: none; justify-self: center; font-size: 11px; line-height: 14px; font-weight: 620; color: var(--text); white-space: nowrap; }
b.fore { font-weight: 500; color: var(--text-2); }
b:nth-of-type(6n + 1) { display: block; }
@container (min-width: 300px) { b:nth-of-type(3n + 1) { display: block; } }
@container (min-width: 560px) { .soc { height: calc(16px + var(--share)); margin: 0 1.5px; border-radius: 4px; } }
@container (min-width: 680px) { b { display: block; } }
</style>
