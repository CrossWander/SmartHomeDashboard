<script setup lang="ts">
// A picture in place of the chart of the schedule (the slot) while the light stays till the end of the day. When outages
// come it turns into the chart: their hours go dark, then its pieces fly to the bars, measured where they stand under it;
// back the same way. A change made while the site was closed is played once at the next visit. With «less motion» set in
// the system the picture stands still and changes at once.
import { computed, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import type { DayView } from '../../../devices/core/hourly'
import { hourCells } from '../../scheduleCompact'
import { sunTimes, type Calm } from './calm'
import { box, clamp, ease, el, H24, set, type Rect, type Stage } from './draw'
import { PICTURES } from './scenes'
import { tr } from '../../../i18n/tr'

const props = defineProps<{
  /** Which picture; none — the chart alone, as if this was not here. */
  picture: string
  /** What is said of the calm; null — the day is not. */
  calm: Calm | null
  today: DayView
  now: number
  /** Another day is picked: its chart, at once. */
  other?: boolean
  /** No numbers over the bars: there is room to sit on one. */
  room?: boolean
}>()

const TURN = 1.7 // s
// How long a change has to hold. Until a station is on line the light is only the schedule's word, and it may be coming.
const HOLD = { chart: 1000, picture: 3000, unseen: 15_000 }
const PREVIEW = 4500

const drawn = computed(() => PICTURES.find((p) => p.id === props.picture && p.scene))
const KEY = 'smd-calm-shown'
const read = () => {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}
/** What stands here, once a change has held; the chart of a calm day is opened over it. */
const chart = ref(!props.calm)
const open = ref(false)
/** A picture just picked is shown on any day, so the user sees what they pick. */
const preview = ref(false)
const goal = computed(() => (!preview.value && (props.other || open.value || chart.value) ? 1 : 0))
function settle(v: boolean) {
  chart.value = v
  open.value = false
  try {
    localStorage.setItem(KEY, v ? 'chart' : 'picture')
  } catch {
    // played again at the next visit
  }
}
const toggle = () => (goal.value ? settle(false) : (open.value = true))

let holding = 0
function hold() {
  clearTimeout(holding)
  const to = !props.calm
  if (drawn.value && to !== chart.value) holding = window.setTimeout(() => settle(to), to ? HOLD.chart : props.calm!.seen ? HOLD.picture : HOLD.unseen)
}

const id = useId()
const stage = ref<HTMLElement>()
const svg = ref<SVGSVGElement>()
const under = ref<HTMLElement>()
const still = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null

let T = 0
let paint: ((c: Stage, t: number) => void) | null = null
let bars: { e: SVGElement; at: Rect | null; kind: string; off: boolean }[] = []
let first = 0 // the first hour of the outages ahead
let c: Stage

/** The hours of the day and the size of the box, and where the chart's bars stand in it. */
function measure() {
  if (!svg.value || !paint) return
  const r = svg.value.getBoundingClientRect()
  if (!r.width || !r.height) return
  const k = Math.max(340 / r.width, 120 / r.height)
  const [w, h] = [r.width * k, r.height * k]
  Object.assign(c, { x: 170 - w / 2, y: 114 - h, w, h })
  svg.value.setAttribute('viewBox', `${c.x} ${c.y} ${w} ${h}`)

  const d = new Date(props.now)
  const hour = (t: number) => (t - new Date(props.now).setHours(0, 0, 0, 0)) / 3_600_000
  const sun = sunTimes(props.now)
  const [month, date] = [d.getMonth(), d.getDate()]
  Object.assign(c, {
    now: d.getHours() + d.getMinutes() / 60, calm: !!props.calm, room: props.room, sun: { rise: hour(sun.rise), set: hour(sun.set) },
    snow: month === 11 || month < 2, garland: month === 11 ? date >= 20 : month === 0 && date <= 7,
  })
  const real = [...under.value!.querySelectorAll('.plot .bar')].map((b) => b.getBoundingClientRect())
  hourCells(props.today, props.now).forEach((cell, i) => {
    const q = real[i]
    bars[i].at = q ? { x: c.x + (q.left - r.left) * k, y: c.y + (q.top - r.top) * k, w: q.width * k, h: q.height * k } : null
    bars[i].off = cell.light[0] === false
    bars[i].kind = `bar${cell.fore ? ' fore' : ''}${cell.soc === null ? ' none' : ''}`
  })
  first = Math.max(0, bars.findIndex((b, i) => b.off && i >= Math.floor(c.now)))
  c.base = bars[0].at ? bars[0].at.y + bars[0].at.h : 96
}

function build() {
  const g = svg.value?.querySelector<SVGGElement>('.pieces')
  if (!g || !drawn.value) return void (paint = null)
  g.replaceChildren()
  paint = drawn.value.scene!(el(g, 'g') as SVGGElement, id)
  bars = H24.map(() => ({ e: el(g, 'rect', { rx: 3.5 }), at: null, kind: '', off: false }))
  c = {
    T, now: 0, x: 0, y: 0, w: 340, h: 120, base: 96, calm: true, room: false, sun: { rise: 6, set: 18 }, snow: false, garland: false,
    // Hours gone are dark as long as the day; those ahead go out from the first on.
    a: (i) => (!bars[i].off ? 0 : i < Math.floor(c.now) ? 1 : ease(clamp((T - 0.03 - Math.min(0.24, Math.max(0, i - first) * 0.03)) / 0.09))),
    m: (delay) => ease(clamp((T - 0.4 - delay) / 0.42)),
    bar: (i) => bars[i].at,
    put: (i, r, opacity) => set(bars[i].e, { ...box(r), opacity: bars[i].at && T < 1 ? opacity : 0, class: `${bars[i].kind}${c.a(i) > 0.5 ? ' off' : ''}` }),
    rise(i, m) {
      const b = bars[i].at
      if (b) c.put(i, { ...b, y: b.y + b.h * (1 - m), h: b.h * m }, clamp(m * 3))
    },
  }
  measure()
}

/** Whether anything of the picture is over the chart. */
const stays = () => !!drawn.value?.stays && props.room
let time = 0
function draw() {
  if (!paint || !under.value) return
  c.T = T
  const s = under.value.style
  s.visibility = T ? '' : 'hidden'
  s.opacity = T < 1 ? String(clamp((T - 0.55) / 0.35)) : ''
  // The bars themselves come last, in place of the pieces that have flown to them.
  under.value.classList.toggle('coming', T < 1)
  stage.value!.classList.toggle('over', T < 1)
  svg.value!.style.visibility = T < 1 || stays() ? '' : 'hidden'
  paint(c, time)
}

let raf = 0
let last = 0
let inView = false
const moving = () => T !== goal.value || ((T < 1 || stays()) && !still?.matches)
function frame(n: number) {
  raf = 0
  const dt = (n - last) / 1000
  // At rest thirty frames a second are enough.
  if (T !== goal.value || dt > 0.03) {
    last = n
    time += Math.min(dt, 0.1)
    const step = Math.min(dt, 0.1) / TURN
    T = Math.abs(goal.value - T) <= step ? goal.value : T + Math.sign(goal.value - T) * step
    draw()
  }
  wake()
}
function wake() {
  if (raf || !inView || !paint || !moving()) return
  if (performance.now() - last > 200) last = performance.now()
  raf = requestAnimationFrame(frame)
}
/** To what is to stand here, with no turn. */
function jump() {
  T = goal.value
  measure()
  draw()
  wake()
}
function turn() {
  if (still?.matches) return jump()
  measure()
  wake()
}

let sized: ResizeObserver
let seen: IntersectionObserver
let previewing = 0
/** Till it has been seen for a while: on a phone the menu it is picked in lies over it. */
function showPicked(left = PREVIEW) {
  const r = stage.value!.getBoundingClientRect()
  const covered = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('[role="dialog"]')
  preview.value = left > 0
  if (left > 0) previewing = window.setTimeout(() => showPicked(covered ? left : left - 500), 500)
}
function start() {
  build()
  if (!paint) return
  sized.observe(stage.value!)
  seen.observe(stage.value!)
  jump()
}
onMounted(() => {
  const was = read()
  if (was) chart.value = was === 'chart'
  sized = new ResizeObserver(() => (measure(), draw()))
  seen = new IntersectionObserver((e) => ((inView = e.at(-1)!.isIntersecting), wake()))
  start()
  hold()
  watch([() => !!props.calm, () => props.calm?.seen], hold)
  watch(goal, turn, { flush: 'post' })
  watch(() => props.other, jump, { flush: 'post' })
  watch([() => props.now, () => props.today, () => props.calm], () => (measure(), draw()), { flush: 'post' })
  watch(() => props.picture, () => {
    sized.disconnect()
    seen.disconnect()
    clearTimeout(previewing)
    clearTimeout(holding)
    chart.value = !props.calm
    preview.value = false
    if (drawn.value && !props.calm && !props.other) showPicked()
    start()
  }, { flush: 'post' })
})
onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  clearTimeout(holding)
  clearTimeout(previewing)
  sized.disconnect()
  seen.disconnect()
})

const LINES = [
  ['night', '--n1', '--n2'], ['morning', '--m1', '--m2'], ['noon', '--d1', '--d2'], ['evening', '--e1', '--e2'], ['warm', '--w1', '--w2'], ['cone', '--c1', '--c2'],
]
/** colour, then the opacity in the middle, and half way out. */
const SPOTS = [['halo', '#ffe3a0', 0.85, 0.3], ['mist', '#fff', 0.6, 0.35], ['pool', 'var(--glow)', 0.55, 0.3]] as const
</script>

<template>
  <slot v-if="!drawn" />
  <template v-else>
    <div ref="stage" class="stage">
      <div ref="under" class="under"><slot /></div>
      <svg ref="svg" class="scene" :role="goal ? undefined : 'img'" :aria-label="goal ? undefined : calm ? `${calm.title}. ${calm.note}` : drawn.title" :aria-hidden="goal ? 'true' : undefined">
        <defs>
          <linearGradient v-for="[n, a, b] in LINES" :id="`${id}-${n}`" :key="n" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" :style="{ stopColor: `var(${a})` }" /><stop offset="1" :style="{ stopColor: `var(${b})` }" />
          </linearGradient>
          <radialGradient v-for="[n, colour, a, b] in SPOTS" :id="`${id}-${n}`" :key="n">
            <stop offset="0" :style="{ stopColor: colour, stopOpacity: a }" /><stop offset=".4" :style="{ stopColor: colour, stopOpacity: b }" /><stop offset="1" :style="{ stopColor: colour, stopOpacity: 0 }" />
          </radialGradient>
        </defs>
        <g class="pieces" />
      </svg>
    </div>
    <div v-if="calm && !other" class="foot">
      <span :class="{ soon: calm.soon }">{{ calm.note }}</span>
      <button type="button" @click="toggle">{{ goal ? tr`Сховати графік` : tr`Графік` }}</button>
    </div>
  </template>
</template>

<style scoped>
.stage {
  /* Room over the bars of a small card, so that it is as high with the chart as with the picture. */
  --more: calc(var(--grow, 0px) + 28px);
  position: relative; display: flex; flex-direction: column; justify-content: center; min-width: 0;
}
.stage.over { min-height: 120px; }
.under { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
.under:has(.charged:not(.named)) { --grow: var(--more); padding-top: 14px; }
.coming :deep(.plot .bar) { visibility: hidden; }
/* The scene's colours: by night, at dawn, by day, at dusk; quieter on a dark page. --d: how much of the day there is. */
.scene {
  --n1: #0e1630; --n2: #26345c; --m1: #4c5c96; --m2: #e39a82; --d1: #3f7db0; --d2: #8fbcd6; --e1: #40366f; --e2: #e07f55;
  --w1: rgb(255 140 80 / 15%); --w2: rgb(255 150 90 / 60%); --c1: rgb(255 217 138 / 85%); --c2: rgb(255 217 138 / 6%);
  --wall-n: #2b3450; --wall-d: #b9a98e; --roof-n: #1c2339; --roof-d: #8a5443; --off-n: #0b0f1e; --off-d: #46536a; --on-n: #ffd98a; --on-d: #ffefa6;
  --leaf-n: #1f4541; --leaf-d: #4c9464; --land-n: #1c323b; --land-d: #6ba168; --cloud-n: #33426b; --cloud-d: #d7e6f0; --snow-n: #7f8fb8; --snow-d: #eaf3fa;
  --bird: #0c1020; --fur: #79839c; --lamp: #ffe2a0; --glow: #ffd98a; --roof: #384257;
  position: absolute; inset: 0; width: 100%; height: 100%; border-radius: 14px; overflow: hidden; pointer-events: none;
}
:root[data-theme='light'] .scene {
  --n1: #23305a; --n2: #4a5c91; --m1: #7c8fd0; --m2: #ffc3a1; --d1: #7dbcf0; --d2: #d9eefb; --e1: #574a93; --e2: #ff9d6b;
  --wall-n: #3a4567; --wall-d: #dfcfb4; --roof-n: #2a3352; --roof-d: #a8654d; --off-n: #141a30; --off-d: #5d6a80; --on-d: #fff2a8;
  --leaf-n: #2c5a52; --leaf-d: #5fae74; --land-n: #2f4a55; --land-d: #8cc383; --cloud-n: #5b6b9d; --cloud-d: #fff; --snow-n: #a9b8dc; --snow-d: #fff;
  --bird: #2b3246; --fur: #3a4157; --lamp: #ffc94d; --glow: #ffcf5c; --roof: #b9c4d6;
}
.scene :deep(.wall) { fill: color-mix(in srgb, var(--wall-d) var(--d), var(--wall-n)); }
.scene :deep(.roof) { fill: color-mix(in srgb, var(--roof-d) var(--d), var(--roof-n)); }
.scene :deep(.wire) { fill: none; stroke: color-mix(in srgb, #6b7383 var(--d), var(--roof-n)); stroke-linecap: round; }
.scene :deep(.leaf) { fill: color-mix(in srgb, var(--leaf-d) var(--d), var(--leaf-n)); }
.scene :deep(.land) { fill: color-mix(in srgb, var(--land-d) var(--d), var(--land-n)); }
.scene :deep(.snow) { fill: color-mix(in srgb, var(--snow-d) var(--d), var(--snow-n)); }
.scene :deep(.cloud) { fill: color-mix(in srgb, var(--cloud-d) var(--d), var(--cloud-n)); }
.scene :deep(.dark) { fill: color-mix(in srgb, var(--off-d) var(--d), var(--off-n)); }
.scene :deep(.lit) { fill: color-mix(in srgb, var(--on-d) var(--d), var(--on-n)); }
.scene :deep(.seg) { fill: none; stroke: var(--ok-fill); stroke-width: 2.4; stroke-linecap: round; }
.scene :deep(.seg.fore) { stroke: color-mix(in srgb, var(--ok-fill) 60%, var(--surface-solid)); }
.scene :deep(.seg.off) { stroke: var(--warn-fill); }
/* The bars as ShowBars draws them. */
.scene :deep(.bar) { --c: var(--ok-fill); fill: var(--c); fill-opacity: 0.85; }
.scene :deep(.bar.off) { --c: var(--warn-fill); }
.scene :deep(.bar.fore) { fill-opacity: 0.28; stroke: var(--c); stroke-dasharray: 3 2; }
.scene :deep(.bar.none) { --c: var(--muted); fill-opacity: 0.16; stroke: none; }
.scene :deep(.bar.none.fore.off) { --c: var(--warn-fill); }
.foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 14px; color: var(--text-2); }
.foot .soon { font-weight: 560; color: var(--warn); }
.foot button { flex: none; min-height: 44px; margin: -8px -10px -8px 0; padding: 0 10px; background: none; color: var(--link); font-size: 14px; font-weight: 600; }
.foot button:hover { text-decoration: underline; }
</style>
