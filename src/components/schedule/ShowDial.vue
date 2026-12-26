<script setup lang="ts">
// The day round a clock of 24 hours, 00 at the top (mockups schedule-shows.png, В of schedule-variants.png): the outer ring is
// the light by the schedule, the inner one what the stations saw, the hand is at now. Compact has the state beside it; the
// other sizes have it inside, and the list of what comes next beside.
import { computed } from 'vue'
import { clock, formatDuration } from '../../devices/core/runway'
import { dayPos, hourCells } from '../scheduleCompact'
import ShowList from './ShowList.vue'
import type { ShowProps } from './types'
import { tr } from '../../i18n/tr'

const props = defineProps<ShowProps>()
const compact = computed(() => props.size === 'compact')
const tomorrow = computed(() => props.day.start > props.now)

// Drawn as strokes: a ring is its middle radius; its thickness is in the styles.
const ring = computed(() => (compact.value ? { light: 120, fact: 92, hand: [-80, -140] } : { light: 111, fact: 91, hand: [-82, -123] }))
const at = (r: number, h: number) => {
  const a = (h / 24) * 2 * Math.PI
  return `${(150 + r * Math.sin(a)).toFixed(2)} ${(150 - r * Math.cos(a)).toFixed(2)}`
}
const arc = (r: number, a: number, b: number) => `M${at(r, a)}A${r} ${r} 0 ${b - a > 12 ? 1 : 0} 1 ${at(r, b)}`
const hourOf = (t: number) => (dayPos(t, props.day.start) / 100) * 24

/** A gap between the hours and none within one: its first half goes a hair under the second. */
const halves = computed(() =>
  hourCells(props.day, props.now).flatMap((c, h) =>
    c.light.map((lit, k) => ({
      d: arc(ring.value.light, k ? h + 0.5 : h + 0.04, k ? h + 0.96 : h + 0.52),
      off: lit === false, unknown: lit === null, past: c.t + (k + 1) * 1_800_000 <= props.now, title: c.title,
    })),
  ),
)
const fact = computed(() => (props.fact?.segments ?? []).map((g) => ({ kind: `k-${g.kind}`, d: arc(ring.value.fact, hourOf(g.from), hourOf(g.to)) })))
const HOURS = [0, 6, 12, 18].map((h) => {
  const [x, y] = at(138, h).split(' ')
  return { x, y, text: String(h).padStart(2, '0') }
})

/** «Без світла», «до 17:00» — of tomorrow how long without light. */
const say = computed(() => {
  const { day, f, status } = props
  if (tomorrow.value) {
    if (day.unknown) return { what: tr`Завтра`, light: '', big: '', then: tr`коли повернеться світло — невідомо`, tone: '' }
    const ms = day.outages.reduce((a, o) => a + o.to - o.from, 0)
    return { what: tr`Завтра`, light: '', big: ms ? formatDuration(ms / 60_000) : '', then: ms ? tr`без світла` : tr`без відключень`, tone: '' }
  }
  const ok = status.pill?.ok ?? null
  const then = f.socNow === null ? '' : `${f.socNow} %${ok === null ? '' : ` · ${ok ? tr`вистачить ✓` : tr`замало ✗`}`}` // «не вистачить» would not fit inside the ring
  return { what: status.what, light: status.dark ? 'off' : 'on', big: status.till, then, tone: ok === null ? '' : ok ? 'ok' : 'bad' }
})
</script>

<template>
  <div class="round" :class="size">
    <div class="dial" data-grows>
      <svg :viewBox="compact ? '10 10 280 280' : '0 0 300 300'" aria-hidden="true">
        <path v-for="(p, i) in halves" :key="i" class="half" :class="{ off: p.off, unknown: p.unknown, past: p.past }" :d="p.d"><title>{{ p.title }}</title></path>
        <path v-for="(g, i) in fact" :key="i" class="fact" :class="g.kind" :d="g.d" />
        <template v-if="!compact"><text v-for="(h, i) in HOURS" :key="i" :x="h.x" :y="h.y">{{ h.text }}</text></template>
        <g v-if="!tomorrow" class="hand" :style="`transform:rotate(${+((dayPos(now, day.start) / 100) * 360).toFixed(2)}deg)`">
          <line x1="150" x2="150" :y1="150 + ring.hand[0]" :y2="150 + ring.hand[1]" />
          <circle v-if="!compact" cx="150" :cy="150 + ring.hand[1]" r="4.5" />
        </g>
      </svg>
      <div v-if="compact" class="mid"><span>{{ tr`зараз` }}</span><b>{{ clock(new Date(now)) }}</b></div>
      <div v-else class="mid">
        <span class="what" :class="say.light">{{ say.what }}</span> <b v-if="say.big" :class="{ long: say.big.length > 8 }">{{ say.big }}</b> <span class="then" :class="say.tone">{{ say.then }}</span>
      </div>
    </div>
    <div v-if="compact" class="beside">
      <span class="what" :class="say.light">{{ say.what }}</span> <b v-if="say.big">{{ say.big }}</b> <span v-if="status.pill" class="pill" :class="{ ok: status.pill.ok, bad: status.pill.ok === false }">{{ status.pill.text }}</span>
    </div>
    <ShowList v-else v-bind="props" />
  </div>
</template>

<style scoped>
.round { --side: 270px; --grown: calc(var(--side) + var(--grow, 0px)); display: flex; flex-direction: column; align-items: center; gap: 16px; }
/* A square; a taller block gives it --grow more height, and width while there is any. The drawing keeps to the middle. */
.dial { position: relative; flex: none; width: min(100%, var(--grown)); }
.dial::before { content: ''; display: block; width: min(100%, var(--side)); aspect-ratio: 1; margin-bottom: var(--grow, 0px); }
svg { position: absolute; inset: 0; width: 100%; height: 100%; }
path { fill: none; }
/* Of solid colours: see-through, the two halves of an hour would show their seam. */
.half { --p: 88%; --c: var(--ok-fill); stroke: color-mix(in srgb, var(--c) var(--p), var(--surface-solid)); stroke-width: 22; }
.half.off { --c: var(--warn-fill); }
.half.unknown { --c: var(--muted); --p: 60%; stroke-dasharray: 2 4; }
.half.past { --p: 40%; }
.fact { stroke-width: 7; }
.k-off { stroke: var(--fact-off, #E8743B); }
.k-on { stroke: var(--ok-dim); }
.k-unseen { stroke: #6B717C; stroke-dasharray: 3 3; }
text { font-size: 13px; fill: var(--muted); text-anchor: middle; dominant-baseline: central; }
.hand { transform-origin: 150px 150px; }
line { stroke: var(--text); stroke-width: 3; stroke-linecap: round; }
circle { fill: var(--text); }
/* Its words grow with it from the size of --side up. */
.round { --word: max(13px, 4.8cqi); --big: max(30px, 11cqi); --long: max(22px, 8.1cqi); }
.mid { container-type: inline-size; position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; text-align: center; }
.mid span { max-width: max(130px, 48cqi); font-size: var(--word); font-weight: 600; text-wrap: balance; }
.mid b { max-width: max(145px, 53.5cqi); font: 660 var(--big)/1.1 var(--display); letter-spacing: -0.02em; text-wrap: balance; }
.mid b.long { max-width: max(120px, 44cqi); font-size: var(--long); } /* «до завтра 02:00» */
.what { color: var(--text-2); }
.what.on { color: var(--ok); }
.what.off { color: var(--warn); }
.then { color: var(--text-2); }
.then.ok { color: var(--ok); }
.then.bad { color: var(--warn); }
.runs { width: 100%; }

/* Beside its words the row is taller by --grow whichever of the two is the taller one; both stand in its middle. */
.compact { --side: 136px; --word: max(11px, 8cqi); --big: max(15px, 11cqi); flex-direction: row; padding-bottom: var(--grow, 0px); }
.compact .dial { width: clamp(136px, 100cqi - 190px, var(--grown)); margin-bottom: calc(var(--grow, 0px) * -1); }
.compact .half { stroke-width: 32; }
.compact .fact { stroke-width: 9; }
.compact line { stroke-width: 6; }
.compact .mid { gap: 0; }
.compact .mid span { font-weight: 500; color: var(--muted); }
.compact .mid b { letter-spacing: 0; }
.beside { position: relative; top: calc(var(--grow, 0px) / 2); display: flex; flex-direction: column; align-items: flex-start; gap: 4px; min-width: 0; }
.beside .what { font-size: 14px; font-weight: 600; }
.beside b { font-size: 24px; font-weight: 660; line-height: 1.15; letter-spacing: -0.01em; }
.pill { padding: 4px 10px; border-radius: 999px; background: var(--surface-3); color: var(--text-2); font-size: 13px; font-weight: 620; white-space: nowrap; }
.pill.ok { background: var(--ok-bg); color: var(--ok); }
.pill.bad { background: var(--warn-bg); color: var(--warn); }

@container (max-width: 299px) {
  .round:not(.compact) { --word: 12px; --big: 26px; --long: 20px; }
  .compact { flex-direction: column; padding-bottom: 0; }
  .compact .dial { width: min(100%, var(--grown)); margin-bottom: 0; }
  .beside { top: 0; align-items: center; text-align: center; }
}
@container (min-width: 620px) {
  .round:not(.compact) { flex-direction: row; gap: 20px; padding-bottom: var(--grow, 0px); }
  .round:not(.compact) { justify-content: center; }
  .round:not(.compact) .dial { width: clamp(var(--side), 100cqi - 20px - var(--beside, 0px), var(--grown)); margin-bottom: calc(var(--grow, 0px) * -1); }
  .runs { position: relative; top: calc(var(--grow, 0px) / 2); flex: 1; width: auto; min-width: 0; max-width: var(--beside, none); }
}
</style>
