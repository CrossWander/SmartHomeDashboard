<script setup lang="ts">
// The day round a clock of 24 hours, 00 at the top (mockups schedule-shows.png, В of schedule-variants.png): the outer ring is
// the light by the schedule, the inner one what the stations saw, the hand is at now. Compact has the state beside it; the
// other sizes have it inside, and the list of what comes next beside.
import { computed } from 'vue'
import { clock, formatDuration } from '../../devices/core/runway'
import { dayPos, hourCells, lightRuns } from '../scheduleCompact'
import ShowList from './ShowList.vue'
import type { ShowProps } from './types'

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
      off: !lit, past: c.t + (k + 1) * 1_800_000 <= props.now, title: c.title,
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
  const { day, f, now, status } = props
  if (tomorrow.value) {
    // An outage off the schedule is held until the schedule next changes: of the hours it takes tomorrow nobody knows.
    const run = lightRuns(f.days).find((r) => r.from <= now && now < r.to)
    if (props.offPlan && run && !run.light && run.to > day.start) return { what: 'Завтра', light: '', big: '', then: 'коли повернеться світло — невідомо', tone: '' }
    const ms = day.outages.reduce((a, o) => a + o.to - o.from, 0)
    return { what: 'Завтра', light: '', big: ms ? formatDuration(ms / 60_000) : '', then: ms ? 'без світла' : 'без відключень', tone: '' }
  }
  const [what, big = ''] = status.title.split(/ (?=до )/)
  const ok = status.pill?.ok ?? null
  const then = f.socNow === null ? '' : `${f.socNow} %${ok === null ? '' : ok ? ' · вистачить ✓' : ' · замало ✗'}` // «не вистачить» would not fit inside the ring
  return { what, light: /без світла/i.test(what) ? 'off' : 'on', big, then, tone: ok === null ? '' : ok ? 'ok' : 'bad' }
})
</script>

<template>
  <div class="round" :class="size">
    <div class="dial">
      <svg :viewBox="compact ? '10 10 280 280' : '0 0 300 300'" aria-hidden="true">
        <path v-for="(p, i) in halves" :key="i" class="half" :class="{ off: p.off, past: p.past }" :d="p.d"><title>{{ p.title }}</title></path>
        <path v-for="(g, i) in fact" :key="i" class="fact" :class="g.kind" :d="g.d" />
        <template v-if="!compact"><text v-for="h in HOURS" :key="h.text" :x="h.x" :y="h.y">{{ h.text }}</text></template>
        <g v-if="!tomorrow" class="hand" :style="`transform:rotate(${+((dayPos(now, day.start) / 100) * 360).toFixed(2)}deg)`">
          <line x1="150" x2="150" :y1="150 + ring.hand[0]" :y2="150 + ring.hand[1]" />
          <circle v-if="!compact" cx="150" :cy="150 + ring.hand[1]" r="4.5" />
        </g>
      </svg>
      <div v-if="compact" class="mid"><span>зараз</span><b>{{ clock(new Date(now)) }}</b></div>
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
.round { display: flex; flex-direction: column; align-items: center; gap: 16px; }
.dial { position: relative; flex: none; width: min(100%, 270px); }
svg { display: block; width: 100%; }
path { fill: none; }
/* Of solid colours: see-through, the two halves of an hour would show their seam. */
.half { --p: 88%; --c: var(--ok-fill); stroke: color-mix(in srgb, var(--c) var(--p), var(--surface-solid)); stroke-width: 22; }
.half.off { --c: var(--warn-fill); }
.half.past { --p: 40%; }
.fact { stroke-width: 7; }
.k-off { stroke: var(--fact-off, #E8743B); }
.k-on { stroke: var(--ok-dim); }
.k-unseen { stroke: #6B717C; stroke-dasharray: 3 3; }
text { font-size: 13px; fill: var(--muted); text-anchor: middle; dominant-baseline: central; }
.hand { transform-origin: 150px 150px; }
line { stroke: var(--text); stroke-width: 3; stroke-linecap: round; }
circle { fill: var(--text); }
.mid { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; text-align: center; }
.mid span { max-width: 130px; font-size: 13px; font-weight: 600; text-wrap: balance; }
.mid b { max-width: 145px; font: 660 30px/1.1 var(--display); letter-spacing: -0.02em; text-wrap: balance; }
.mid b.long { max-width: 120px; font-size: 22px; } /* «до завтра 02:00» */
.what { color: var(--text-2); }
.what.on { color: var(--ok); }
.what.off { color: var(--warn); }
.then { color: var(--text-2); }
.then.ok { color: var(--ok); }
.then.bad { color: var(--warn); }
.runs { width: 100%; }

.compact { flex-direction: row; }
.compact .dial { width: 136px; }
.compact .half { stroke-width: 32; }
.compact .fact { stroke-width: 9; }
.compact line { stroke-width: 6; }
.compact .mid { gap: 0; }
.compact .mid span { font-size: 11px; font-weight: 500; color: var(--muted); }
.compact .mid b { font-size: 15px; letter-spacing: 0; }
.beside { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; min-width: 0; }
.beside .what { font-size: 14px; font-weight: 600; }
.beside b { font-size: 24px; font-weight: 660; line-height: 1.15; letter-spacing: -0.01em; }
.pill { padding: 4px 10px; border-radius: 999px; background: var(--surface-3); color: var(--text-2); font-size: 13px; font-weight: 620; white-space: nowrap; }
.pill.ok { background: var(--ok-bg); color: var(--ok); }
.pill.bad { background: var(--warn-bg); color: var(--warn); }

@container (max-width: 299px) {
  .mid span { font-size: 12px; }
  .mid b { font-size: 26px; }
  .mid b.long { font-size: 20px; }
  .compact { flex-direction: column; }
  .beside { align-items: center; text-align: center; }
}
@container (min-width: 620px) {
  .round:not(.compact) { flex-direction: row; gap: 20px; }
  .runs { flex: 1; width: auto; min-width: 0; }
}
</style>
