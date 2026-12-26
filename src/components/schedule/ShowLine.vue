<script setup lang="ts">
// The day's charge as a line (mockups schedule-shows.png, Б of schedule-variants.png): as recorded until now, broken where
// nobody recorded it, then dashed as the forecast goes; a dot at now and one when the light is back, with the charge then.
import { computed } from 'vue'
import { chargeLine, hourCells, sayCharge, type Point } from '../scheduleCompact'
import DayFrame from './DayFrame.vue'
import type { ShowProps } from './types'
import { tr } from '../../i18n/tr'

const props = defineProps<ShowProps>()
const cells = computed(() => hourCells(props.day, props.now))
const line = computed(() => chargeLine(props.day, props.now, props.f))
// A single point is drawn too: a line to itself, with a round end.
const path = (p: Point[]) => `M${[...p, p.at(-1)!].map(([x, y]) => `${x.toFixed(2)} ${100 - y}`).join('L')}`
const area = (p: Point[]) => `${path(p)}V100H${p[0][0].toFixed(2)}Z`
const place = ([x, y]: Point) => ({ left: `${x}%`, bottom: `${y}%` })

/** The charge when the light is back: over its dot, or beside it where the line climbs from there. */
const then = computed(() => {
  const { back, ahead } = line.value
  if (!back || props.size === 'compact') return null
  const next = ahead.find((p) => p[0] > back[0])
  const climbs = next !== undefined && next[1] > back[1] + 1 && back[0] < 80
  return { climbs, soc: `≈\u00a0${back[1]}\u00a0%`, at: props.status.title.match(/\d\d:\d\d$/)?.[0], style: { ...place(back), '--at': back[0] / 100 } }
})
</script>

<template>
  <DayFrame v-bind="props" charged thread :say="sayCharge(cells)">
    <i v-for="c in cells" :key="c.t" class="cell" :title="c.title" />
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <path v-for="(p, i) in line.past" :key="`a${i}`" class="area" :d="area(p)" />
      <path v-for="(p, i) in line.past" :key="i" class="past" :d="path(p)" />
      <path v-if="line.ahead.length" class="ahead" :d="path(line.ahead)" />
    </svg>
    <i v-if="line.back" class="dot back" :style="place(line.back)" />
    <i v-if="line.at" class="dot" :style="place(line.at)" />
    <span v-if="then" class="then" :class="{ climbs: then.climbs }" :style="then.style">{{ then.soc }}<span>{{ ' ' }}{{ tr`о ${then.at}` }}</span></span>
  </DayFrame>
</template>

<style scoped>
.cell { align-self: stretch; }
svg, .dot, .then { position: absolute; pointer-events: none; }
svg { inset: 0; width: 100%; height: 100%; overflow: visible; }
path { fill: none; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; vector-effect: non-scaling-stroke; }
.past { stroke: var(--text); }
.ahead { stroke: var(--accent); stroke-linecap: butt; stroke-dasharray: 5 4; }
.area { fill: color-mix(in srgb, var(--text) 8%, transparent); stroke: none; }
.dot { z-index: 1; width: 9px; height: 9px; margin: 0 0 -4.5px -4.5px; border-radius: 50%; background: var(--text); box-shadow: 0 0 0 2px var(--surface-solid); }
.dot.back { width: 7px; height: 7px; margin: 0 0 -3.5px -3.5px; background: var(--accent); box-shadow: none; }
/* Never past the day's end (cqi is the card, --g the room for the scale). */
.then { z-index: 1; transform: translate(min(5px, (1 - var(--at)) * (100cqi - var(--g)) - 100%), -5px); padding: 0 2px; border-radius: 3px; background: color-mix(in srgb, var(--surface-solid) 78%, transparent); color: var(--text); font-size: 12px; font-weight: 620; line-height: 15px; white-space: nowrap; }
.then.climbs { transform: translate(8px, 70%); }
/* In a narrow card the hours below say when. */
.then span { display: none; }
@container (min-width: 680px) { .then span { display: inline; } }
</style>
