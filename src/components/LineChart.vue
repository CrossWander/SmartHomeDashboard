<script lang="ts">
// One timer for all charts: they share one hover, so a tap on one chart cancels the other's pending clear.
let touchTimer = 0
</script>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, useId } from 'vue'
import { gapKind, gapNote, splitGaps, tickLabel, timeTicks, type Point } from '../devices/core/history'
import { clock, formatDuration } from '../devices/core/runway'
import { num, tr } from '../i18n/tr'

export interface Series {
  name: string
  color: string
  value: (p: Point) => number
  /** Filled down to zero instead of a line (the mockup's "вхід, W"). */
  area?: boolean
  /** Line width; 2 by default. */
  width?: number
  /** A dot on the latest value (the mockup's charge line). */
  dot?: boolean
}

const props = withDefaults(
  defineProps<{
    label: string
    unit: string
    points: Point[]
    series: Series[]
    yMax: number
    from: number
    to: number
    hover: number | null
    /** Periods without the grid, drawn as flat grey bands behind the lines. */
    bands?: { from: number; to: number }[]
    /** Longer pauses between points break the line; wider for averaged points. */
    gapMs?: number
    /** Plot height in px; the card may ask for --plot-grow more. */
    height?: number
    /** Legend under the label; off when the card's header already has one. */
    legend?: boolean
    /** Joins each line across a gap with a dashed one (the charge chart). */
    bridge?: boolean
    /** Says in each gap what the charge tells the station did then (the chart under the charge). */
    gapNotes?: boolean
    /** The last point before the window: a gap that began earlier (a night or days off) gets its line and note too. */
    before?: Point | null
    /** Hatches the time nobody recorded, up to now too, and marks the right edge: «зараз». */
    marks?: boolean
  }>(),
  { height: 180, legend: true },
)
const emit = defineEmits<{ 'update:hover': [t: number | null] }>()

const H = ref(props.height)
// The same on every chart, so stacked charts share one time axis.
const PAD = { l: 40, r: 10, t: 10, b: 24 }
const wrap = ref<HTMLElement>()
const width = ref(600)
let ro: ResizeObserver | undefined
onMounted(() => {
  ro = new ResizeObserver(([e]) => {
    width.value = Math.max(PAD.l + PAD.r + 1, e.contentRect.width)
    H.value = Math.floor(e.contentRect.height)
  })
  ro.observe(wrap.value!)
})
onUnmounted(() => ro?.disconnect())

const plotW = computed(() => width.value - PAD.l - PAD.r)
const bottom = computed(() => H.value - PAD.b)
const x = (t: number) => PAD.l + ((t - props.from) / (props.to - props.from)) * plotW.value
const y = (v: number) => PAD.t + (1 - Math.min(v, props.yMax) / props.yMax) * (bottom.value - PAD.t)

const MINUTE = 60_000
const pause = computed(() => props.gapMs ?? 2 * MINUTE)
const segments = computed(() => splitGaps(props.points, props.gapMs))
const paths = computed(() =>
  props.series.map((s) =>
    segments.value
      .map((seg) => {
        const pts = seg.map((p) => `${x(p.t).toFixed(1)},${y(s.value(p)).toFixed(1)}`)
        if (s.area) {
          const base = bottom.value.toFixed(1)
          // A lone point is a thin bar, as the line series draws it as a dot.
          if (seg.length === 1) pts.push(`${(x(seg[0].t) + 1.5).toFixed(1)},${y(s.value(seg[0])).toFixed(1)}`)
          return `M${pts[0].split(',')[0]},${base}L${pts.join('L')}L${pts.at(-1)!.split(',')[0]},${base}Z`
        }
        return `M${pts[0]}L${pts.length > 1 ? pts.slice(1).join('L') : pts[0]}` // lone point = round-cap dot
      })
      .join(''),
  ),
)
// Where nothing was recorded: from the end of one piece of the line to the start of the next,
// and from the last reading before the window when the first piece starts after a gap.
const gaps = computed(() => {
  const out = segments.value.slice(1).map((seg, i) => ({ a: segments.value[i].at(-1)!, b: seg[0] }))
  const first = props.points[0]
  if (props.before && first && first.t - props.before.t > pause.value) out.unshift({ a: props.before, b: first })
  return out
})
// How long nothing has been recorded up to now, 0 while the station is on line: a minute is written when the next one
// begins, the window moves once a minute, and with a reading a minute the next may be late (as in `outages`).
const silent = computed(() => {
  const end = props.points.at(-1)
  const ms = props.marks && end ? props.to - end.t : 0
  return ms > Math.max(pause.value + MINUTE, 4 * MINUTE) ? ms : 0
})
const hatches = computed(() => {
  const first = props.points[0]
  if (!props.marks || !first) return []
  const spans = gaps.value.map(({ a, b }) => [Math.max(a.t, props.from), b.t])
  if (!props.before && first.t - props.from > pause.value) spans.unshift([props.from, first.t]) // before the first minute ever
  if (silent.value) spans.push([props.to - silent.value, props.to])
  return spans.map(([a, b]) => ({ x: x(a), w: x(b) - x(a) }))
})
const hatch = useId()
// A gap from before the window starts at its left edge, at the value the dashed line has there.
const edge = (a: Point, b: Point, v: (p: Point) => number) => {
  const t = Math.max(a.t, props.from)
  return { t, v: v(a) + ((v(b) - v(a)) * (t - a.t)) / (b.t - a.t) }
}
const bridges = computed(() =>
  props.bridge
    ? props.series
        .filter((s) => !s.area)
        .flatMap((s) =>
          gaps.value.map(({ a, b }) => {
            const e = edge(a, b, s.value)
            return { color: s.color, d: `M${x(e.t).toFixed(1)},${y(e.v).toFixed(1)}L${x(b.t).toFixed(1)},${y(s.value(b)).toFixed(1)}` }
          }),
        )
    : [],
)
const NOTE_MIN = 96 // px: a narrower gap has no room for the words
const notes = computed(() =>
  props.gapNotes
    ? gaps.value
        .map(({ a, b }) => {
          const left = x(Math.max(a.t, props.from))
          return { left, width: x(b.t) - left, text: gapNote(gapKind(a, b)) }
        })
        .filter((n) => n.width >= NOTE_MIN)
    : [],
)
// Areas first, so the lines stay on top.
const order = computed(() => props.series.map((s, i) => ({ s, i })).sort((a, b) => Number(!!b.s.area) - Number(!!a.s.area)))

const yTicks = computed(() => [0, props.yMax / 2, props.yMax])
// Labels on round local times (days for a week), as many as fit the width; formatted once here, not on every hover.
// A label centred closer than ~16 px to the right edge would be cut off; «зараз» there needs 58.
const xTicks = computed(() => timeTicks(props.from, props.to, plotW.value).filter((k) => x(k.t) <= width.value - PAD.r - (props.marks ? 58 : 16)))
// Over more than a day a bare time does not say which day.
const tipTime = (t: number) => (props.to - props.from > 24 * 3600_000 ? `${tickLabel(t, 1440)}, ${clock(new Date(t))}` : clock(new Date(t)))

const MIN_BAND = 3 // px: a short outage in a week view still has to show
const bandRects = computed(() => {
  const out: { x: number; w: number }[] = []
  for (const b of [...(props.bands ?? [])].sort((p, q) => p.from - q.from)) {
    const x1 = x(Math.max(b.from, props.from))
    const x2 = x(Math.min(b.to, props.to))
    if (x2 <= x1) continue
    const prev = out.at(-1)
    // Outages closer than a pixel are one band: a flapping grid must not draw thousands of rects.
    if (prev && x1 - (prev.x + prev.w) < 1) prev.w = Math.max(prev.w, x2 - prev.x)
    else out.push({ x: x1, w: x2 - x1 })
  }
  const right = width.value - PAD.r
  return out.map((b) => (b.w >= MIN_BAND ? b : { x: Math.min(b.x, right - MIN_BAND), w: MIN_BAND }))
})

const last = computed(() => props.points.at(-1) ?? null)
const hovered = computed(() => (props.hover === null ? null : props.points.find((p) => p.t === props.hover) ?? null))
// What a screen reader hears instead of the picture: each line from its lowest to its highest value, and its last one.
const summary = computed(() => {
  const span = tr`${props.label} за ${formatDuration(Math.round((props.to - props.from) / 60_000))}`
  if (!props.points.length) return span
  const line = (s: Series) => {
    const v = props.points.map(s.value)
    return tr`${s.name} від ${num(Math.min(...v))} до ${num(Math.max(...v))} ${props.unit}, останнє значення ${num(v.at(-1)!)} ${props.unit}`
  }
  const late = silent.value ? tr`; останні ${formatDuration(Math.round(silent.value / MINUTE))} даних немає` : ''
  return `${span}: ${props.series.map(line).join('; ')}${late}`
})
// Beside the point when there is room. On a narrow chart neither side has room for its 150 px:
// then it moves down from the top to the first height where it covers none of the hovered dots.
const tipStyle = computed(() => {
  const p = hovered.value
  if (!p) return {}
  const px = x(p.t)
  if (px + 160 <= width.value) return { left: `${px + 10}px` }
  if (px >= 160) return { left: `${px - 160}px` }
  const h = 20 + 17 * (props.series.length + 1) // tip height: the time and a line per series
  const ys = props.series.map((s) => y(s.value(p)))
  for (let top = 8; top <= bottom.value - h; top += 4) if (ys.every((v) => v < top - 6 || v > top + h + 6)) return { left: '0px', top: `${top}px` }
  return { left: '0px' }
})

// A finger lifts right after a tap: the tooltip stays a few seconds instead of vanishing with it.
function onLeave(e: PointerEvent) {
  clearTimeout(touchTimer)
  if (e.pointerType === 'touch') touchTimer = window.setTimeout(() => emit('update:hover', null), 3000)
  else emit('update:hover', null)
}
onUnmounted(() => clearTimeout(touchTimer))

function onMove(e: PointerEvent) {
  clearTimeout(touchTimer)
  const rect = (e.currentTarget as SVGElement).getBoundingClientRect()
  const t = props.from + ((e.clientX - rect.left - PAD.l) / plotW.value) * (props.to - props.from)
  let best: Point | null = null
  for (const p of props.points) if (!best || Math.abs(p.t - t) < Math.abs(best.t - t)) best = p
  emit('update:hover', best && Math.abs(best.t - t) <= 10 * 60_000 ? best.t : null)
}
</script>

<template>
  <figure class="chart">
    <figcaption>
      <span class="title">{{ label }}</span>
      <span v-if="legend && series.length > 1" class="legend">
        <span v-for="(s, i) in series" :key="i"><i :style="{ background: s.color }"></i>{{ s.name }}</span>
      </span>
    </figcaption>
    <div ref="wrap" class="plot" data-touch :style="{ height: `calc(${height}px + var(--plot-grow, 0px))` }">
      <svg :width="width" :height="H" role="img" :aria-label="summary" @pointerdown="onMove" @pointermove="onMove" @pointerleave="onLeave">
        <rect v-for="(b, i) in bandRects" :key="i" class="band" :x="b.x" :y="PAD.t" :width="b.w" :height="bottom - PAD.t" fill="#1C2027" />
        <template v-if="marks">
          <pattern :id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect class="stripe" width="2" height="6" /></pattern>
          <rect v-for="(g, i) in hatches" :key="`g${i}`" class="gap" :x="g.x" :y="PAD.t" :width="g.w" :height="bottom - PAD.t" :fill="`url(#${hatch})`" />
        </template>
        <g class="grid">
          <line v-for="(v, i) in yTicks" :key="i" :class="{ base: v === 0 }" :x1="PAD.l" :x2="width - PAD.r" :y1="y(v)" :y2="y(v)" />
        </g>
        <g class="axis">
          <text v-for="(v, i) in yTicks" :key="i" :x="PAD.l - 8" :y="y(v) + 4" text-anchor="end">{{ v }}</text>
          <text v-for="k in xTicks" :key="k.t" :x="x(k.t)" :y="H - 6" text-anchor="middle">{{ k.label }}</text>
          <text v-if="marks" :x="width - PAD.r" :y="H - 6" text-anchor="end" class="at-now">{{ tr`зараз` }}</text>
        </g>
        <line v-if="marks" class="now" :x1="width - PAD.r" :x2="width - PAD.r" :y1="PAD.t" :y2="bottom" />
        <path v-for="(b, i) in bridges" :key="`b${i}`" :d="b.d" :stroke="b.color" class="bridge" />
        <template v-for="(o, i) in order" :key="i">
          <path v-if="o.s.area" :d="paths[o.i]" :fill="o.s.color" class="area" />
          <path v-else :d="paths[o.i]" :stroke="o.s.color" :stroke-width="o.s.width ?? 2" class="line" />
        </template>
        <template v-if="last">
          <circle v-for="(s, i) in series.filter((s) => s.dot)" :key="i" :cx="x(last.t)" :cy="y(s.value(last))" r="4" :fill="s.color" class="dot-last" />
        </template>
        <g v-if="hovered">
          <line class="cross" :x1="x(hovered.t)" :x2="x(hovered.t)" :y1="PAD.t" :y2="bottom" />
          <circle v-for="(s, i) in series" :key="i" :cx="x(hovered.t)" :cy="y(s.value(hovered))" r="4" :fill="s.color" class="dot" />
        </g>
      </svg>
      <div v-for="(n, i) in notes" :key="i" class="gap-note" :style="{ left: `${n.left}px`, width: `${n.width}px`, top: `${PAD.t}px`, height: `${bottom - PAD.t}px` }"><span :class="{ said: marks }">{{ n.text }}</span></div>
      <div v-if="hovered" class="tip" :style="tipStyle">
        <b>{{ tipTime(hovered.t) }}</b>
        <div v-for="(s, i) in series" :key="i"><i :style="{ background: s.color }"></i>{{ s.name }}: {{ num(s.value(hovered)) }} {{ unit }}</div>
      </div>
    </div>
  </figure>
</template>

<style scoped>
.chart { margin: 0; }
figcaption { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px; margin-bottom: 4px; font-size: 12px; color: var(--muted); }
.legend { display: flex; gap: 14px; color: var(--text-2); font-size: 13px; }
i { display: inline-block; width: 10px; height: 10px; border-radius: 3px; margin-right: 6px; vertical-align: -1px; }
.plot { position: relative; }
svg { display: block; touch-action: pan-y; }
.grid line { stroke: var(--track); stroke-width: 1; }
.grid line.base { stroke: var(--axis, #2E333C); }
.band { fill: var(--band); } /* over the fill attribute: the theme's colour */
.axis text { fill: var(--muted); font-size: 11px; }
.line { fill: none; stroke-linejoin: round; stroke-linecap: round; }
.area { opacity: 0.7; }
.bridge { fill: none; stroke-width: 1.5; stroke-dasharray: 4 4; opacity: 0.6; }
.gap-note { position: absolute; display: flex; align-items: center; justify-content: center; padding: 0 8px; text-align: center; font-size: 12px; line-height: 1.3; color: var(--muted); overflow: hidden; pointer-events: none; }
.gap-note .said { padding: 3px 8px; border-radius: 8px; background: var(--surface-solid); }
.stripe { fill: var(--muted); opacity: 0.28; }
.now { stroke: var(--muted); stroke-width: 1; stroke-dasharray: 3 3; }
.axis .at-now { font-weight: 650; fill: var(--text); }
.cross { stroke: var(--muted); stroke-width: 1; stroke-dasharray: 3 3; }
.dot { stroke: var(--surface-solid); stroke-width: 2; }
.tip { position: absolute; top: 8px; width: 150px; padding: 8px 10px; border-radius: 10px; background: var(--raised-solid); border: 1px solid var(--line); font-size: 13px; pointer-events: none; }
</style>
