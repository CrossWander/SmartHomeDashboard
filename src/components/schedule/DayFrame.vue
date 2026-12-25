<script setup lang="ts">
// The 24 hours a picture of the schedule is drawn on: the outages behind, the hours below, now, and today as the stations
// saw it. The picture itself comes in the slot, on a grid of 24 columns. Compact it says nothing in words but the hours;
// otherwise the outages are named: over their bands in a wide card, in a line above in a narrow one, where they would not fit.
import { computed } from 'vue'
import { dayEndOf, dayPos } from '../scheduleCompact'
import FactStrip from './FactStrip.vue'
import type { ShowProps } from './types'

/**
 * charged: the picture's height is the charge, so it gets the scale and the limit; otherwise it is rows, as tall as they are.
 * thread: the picture has no columns: an hour is written at its moment, and now is a line in a wide card too, not a frame;
 * gutter: px left of the hours for the names of the rows; say: the picture's numbers, for a screen reader.
 */
const props = defineProps<ShowProps & { charged?: boolean; thread?: boolean; gutter?: number; say?: string }>()
const UNKNOWN = 'Коли повернеться світло — невідомо'
const pos = (t: number) => dayPos(t, props.day.start)
const named = computed(() => props.size !== 'compact')
const isToday = computed(() => props.now >= props.day.start && props.now < dayEndOf(props.day.start))
const hour = computed(() => new Date(props.now).getHours())
const drawn = computed(() => {
  const outages = [props.day.unknown && UNKNOWN, ...props.day.outages.map((o) => o.title)].filter(Boolean).join(', ') || 'Відключень немає'
  return [`${props.day.label} по годинах. ${outages}.`, named.value && props.say].filter(Boolean).join(' ')
})
// By the day's end a title is wider than what is left of the day: it ends with the day.
const last = (t: number) => pos(t) > 86
// A title takes three hours of the narrowest card that has them over the bands; one that ends with the day, the last three.
const near = computed(() => [props.day.unknown ?? [], props.day.outages].flat().some((o, i, all) => i > 0 && (last(o.from) ? pos(all[i - 1].from) > 75 : pos(o.from) - pos(all[i - 1].from) < 12.5)))
const line = computed(() => props.day.outages.map((o) => o.title.replace(/^Без світла ?/, '')).filter(Boolean).join(', '))
const hours = computed(() => (named.value ? Array.from({ length: 24 }, (_, h) => h) : Array.from({ length: 8 }, (_, h) => h * 3)))
</script>

<template>
  <div class="day" :class="{ named, charged, thread, near, none: !day.outages.length && !day.unknown, long: nowTag.length > 24 }" :style="{ '--x': pos(now) / 100, '--g': gutter && `${gutter}px` }">
    <p v-if="named && day.unknown" class="line unknown" aria-hidden="true">{{ UNKNOWN }}</p>
    <p v-if="named && day.outages.length" class="line" aria-hidden="true">Без світла {{ line }}</p>
    <div class="plot" role="img" :aria-label="drawn">
      <template v-if="named && charged">
        <i v-for="v in [0, 50, 100]" :key="v" class="rule" :style="{ bottom: `${v}%` }"><span>{{ v }}</span></i>
      </template>
      <i v-if="named && day.unknown" class="band unknown" :style="{ left: 0, width: `${pos(day.unknown.to)}%` }"><span class="title">Невідомо</span></i>
      <template v-if="named || charged">
        <i v-for="o in day.outages" :key="o.from" class="band" :style="{ left: `${pos(o.from)}%`, width: `${pos(o.to) - pos(o.from)}%` }">
          <span v-if="named" class="title" :class="{ last: last(o.from) }">{{ o.title.replace('світла ', 'світла\n') }}</span>
        </i>
      </template>
      <slot />
      <i v-if="charged && limit !== null" class="limit" :style="{ bottom: `${limit}%` }" />
      <template v-if="isToday">
        <i v-if="named" class="hour" :style="{ left: `${(hour / 24) * 100}%` }" />
        <i class="now" :style="{ left: `${pos(now)}%` }" />
        <span v-if="named" class="tag">{{ nowTag }}</span>
      </template>
    </div>
    <div class="axis" aria-hidden="true"><span v-for="h in hours" :key="h" :style="{ gridColumn: h + 1 }">{{ String(h).padStart(2, '0') }}</span></div>
    <FactStrip v-if="named && fact" class="strip" :segments="fact.segments" :start="day.start" />
  </div>
</template>

<style scoped>
/* --g: the room left of the hours; --lift: over the plot, for the numbers standing on it. */
.day { --g: 0px; --lift: 4px; display: flex; flex-direction: column; gap: 4px; margin-top: 8px; }
.day.charged { --lift: 16px; }
.plot, .axis { display: grid; grid-template-columns: repeat(24, minmax(0, 1fr)); }
.plot, .axis, .strip { margin-left: var(--g); }
.plot { position: relative; isolation: isolate; align-items: end; }
.charged .plot { height: 52px; }
.band, .limit, .now, .rule, .hour, .tag { position: absolute; pointer-events: none; }
.band { z-index: -1; top: -4px; bottom: 0; border-radius: 6px; background: var(--band); } /* behind the picture, whatever it is drawn with */
.limit { left: 0; right: 0; border-top: 1px dashed var(--err-fill); opacity: 0.7; }
.now { top: -8px; bottom: var(--now-end, -2px); width: 2px; margin-left: -1px; border-radius: 1px; background: var(--text); }
.axis span { justify-self: center; font-size: 11px; line-height: 14px; color: var(--muted); white-space: nowrap; }
.day:not(.named) .axis span:nth-child(even) { display: none; }
.thread .axis span { justify-self: start; transform: translateX(-50%); }

/* With words. --up: over the plot, the numbers on it and now's tag. */
.named { --up: calc(24px + var(--lift)); margin-top: 0; }
@container (max-width: 679px) { .named.long { --up: calc(40px + var(--lift)); } } /* «востаннє 28 листопада о 22:32 · 62 %» takes two lines on a phone */
.named .plot { margin-top: var(--up); }
.named.charged .plot { height: 132px; }
.named .band { top: calc(2px - var(--lift)); border-radius: 8px; }
.named .limit { border-top-width: 1.5px; opacity: 0.9; }
.line { margin: 0; font-size: 13px; font-weight: 600; color: var(--warn); }
.band.unknown { background: color-mix(in srgb, var(--muted) 12%, transparent); }
.line.unknown, .unknown .title { color: var(--text-2); }
.rule { left: 0; right: 0; border-top: 1px solid var(--line); }
.rule span, .title, .hour { display: none; }
.named .now { top: calc(var(--lift) * -1); }
/* In the middle over now, but never past the day's ends. cqi is the card (ScheduleView is the container). */
.tag {
  --w: calc(100cqi - var(--g));
  left: calc(var(--x) * 100%); bottom: calc(100% + var(--lift)); width: max-content; max-width: var(--w); padding: 3px 9px; border-radius: 9px;
  background: var(--text); color: var(--bg); font-size: 12px; font-weight: 700; line-height: 1.2;
  transform: translateX(clamp(var(--x) * -1 * var(--w), -50%, (1 - var(--x)) * var(--w) - 100%));
}
.named .axis span { display: none; }
.named .axis span:nth-child(3n + 1) { display: inline; }

@container (min-width: 420px) {
  .named { --g: 34px; }
  .rule span { display: block; position: absolute; right: calc(100% + 6px); top: -7px; font-size: 11px; line-height: 14px; font-style: normal; color: var(--muted); }
}
@container (min-width: 560px) {
  .day:not(.named) .axis span:nth-child(even) { display: inline; }
  .charged:not(.named) .plot { height: 60px; }
}
/* Wide enough for a number over every hour: the outages are named over their bands, now is a frame round its hour. */
@container (min-width: 680px) {
  .named { --up: calc(58px + var(--lift)); }
  .named.none, .named.near { --up: calc(24px + var(--lift)); }
  .day:not(.near) .line, .near .title { display: none; }
  .named .band { top: calc(var(--up) * -1); border-radius: 10px; }
  .title { display: block; position: absolute; top: 5px; left: 7px; font-size: 12px; font-style: normal; font-weight: 600; line-height: 1.25; color: var(--warn); white-space: pre; }
  .title.last { left: auto; right: 7px; text-align: right; }
  .named .axis span { display: inline; }
  .named .now { display: none; }
  .hour { display: block; top: calc(-1px - var(--lift)); bottom: -20px; width: calc(100% / 24); border: 1.5px solid var(--text); border-radius: 8px; }
  .tag { bottom: calc(100% + 2px + var(--lift)); }
  .thread .now { display: block; }
  .thread .hour { display: none; }
}
</style>
