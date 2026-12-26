<script setup lang="ts">
// Reads the minute history from useStation(), and for 15 minutes and an hour its live readings.
// show 'marked': the time without data hatched, now at the edge, and the legend, which names it, under the charts.
import { computed, onUnmounted, ref, watchEffect } from 'vue'
import { downsample, lastBefore, outages, type Point } from '../devices/core/history'
import { useStation } from '../devices/core/stations'
import LineChart, { type Series } from './LineChart.vue'
import { tr } from '../i18n/tr'

const props = defineProps<{ show?: string }>()
const marked = computed(() => props.show === 'marked')
const { history, recent } = useStation()

const HOUR = 3600_000
// Periods of the mockup's "Заряд і потужність" card, and two short ones to see a load come and go.
const RANGES = [
  { id: 0.25, label: tr`15 хв` },
  { id: 1, label: tr`1 год` },
  { id: 6, label: tr`6 год` },
  { id: 24, label: tr`24 год` },
  { id: 168, label: tr`7 днів` },
] as const
const range = ref<(typeof RANGES)[number]['id']>(24)
const short = computed(() => range.value <= 1)

// The window moves every 5 s on the short periods (readings come every 3 s), every minute on the others.
const now = ref(Date.now())
let tick = 0
watchEffect(() => {
  clearInterval(tick)
  tick = window.setInterval(() => (now.value = Date.now()), short.value ? 5000 : 60_000)
  now.value = Date.now()
})
onUnmounted(() => clearInterval(tick))
const hover = ref<number | null>(null)

const win = computed(() => ({ from: now.value - range.value * HOUR, to: now.value }))
const bands = computed(() =>
  outages(history.value, now.value)
    .map((o) => ({ from: o.start, to: o.end ?? now.value }))
    .filter((b) => b.to > win.value.from && b.from < win.value.to),
)
// More than a day of minutes is averaged to 10 minutes: it draws the same and stays light.
const long = computed(() => range.value > 24)
const points = computed(() => {
  const inside = (p: Point) => p.t >= win.value.from && p.t <= win.value.to
  if (short.value) {
    // Live readings where there are any; before them (the page was just opened) the stored minutes.
    const first = recent.value[0]?.t ?? Infinity
    return [...history.value.filter((p) => inside(p) && p.t < first), ...recent.value.filter(inside)]
  }
  const mine = history.value.filter(inside)
  return long.value ? downsample(mine, 10) : mine
})
const gapMs = computed(() => (long.value ? 25 * 60_000 : undefined))
// Where a gap that runs into the window began: a night or days with the station off.
const before = computed(() => lastBefore(history.value, win.value.from))

// Colours of the mockup: charge white, output amber, input a filled blue area.
const SOC: Series[] = [{ name: tr`заряд`, color: 'var(--text)', value: (p) => p.soc, width: 2.5, dot: true }]
const POWER: Series[] = [
  { name: tr`вхід`, color: 'var(--in-area)', value: (p) => p.inW, area: true },
  { name: tr`вихід`, color: 'var(--warn-fill)', value: (p) => p.outW, width: 1.5 },
]
const KEYS = [
  { mark: 'ln', color: 'var(--text)', text: tr`заряд, %` },
  { mark: 'ln', color: 'var(--warn-fill)', text: tr`вихід, W` },
  { mark: 'sq', color: 'var(--in-area)', text: tr`вхід, W` },
  { mark: 'sq off', text: tr`без світла` },
]
const wMax = computed(() => Math.max(100, Math.ceil(Math.max(0, ...points.value.map((p) => Math.max(p.outW, p.inW))) / 100) * 100))
</script>

<template>
  <section class="card chart-card" aria-labelledby="chart-h">
    <div class="head">
      <h2 id="chart-h">{{ tr`Заряд і потужність` }}</h2>
      <div class="tools">
        <div v-if="!marked" class="key" aria-hidden="true">
          <span v-for="(k, i) in KEYS" :key="i"><i :class="k.mark" :style="{ background: k.color }"></i>{{ k.text }}</span>
        </div>
        <div class="seg small many" role="group" :aria-label="tr`Період`">
          <button v-for="r in RANGES" :key="r.id" :aria-pressed="range === r.id" @click="range = r.id">{{ r.label }}</button>
        </div>
      </div>
    </div>

    <template v-if="points.length">
      <LineChart v-model:hover="hover" data-grows :label="tr`заряд, %`" unit="%" :points="points" :series="SOC" :y-max="100" :from="win.from" :to="win.to" :bands="bands" :gap-ms="gapMs" :height="170" :legend="false" :before="before" :marks="marked" bridge />
      <LineChart v-model:hover="hover" :label="tr`потужність, W`" unit="W" :points="points" :series="POWER" :y-max="wMax" :from="win.from" :to="win.to" :bands="bands" :gap-ms="gapMs" :height="140" :legend="false" :before="before" :marks="marked" gap-notes />
      <div v-if="marked" class="key" aria-hidden="true">
        <span v-for="(k, i) in [...KEYS, { mark: 'sq unseen', color: undefined, text: tr`немає даних` }]" :key="i"><i :class="k.mark" :style="{ background: k.color }"></i>{{ k.text }}</span>
      </div>
    </template>
    <p v-else class="muted">{{ tr`За цей період ще немає даних — вони пишуться, лише поки сайт відкритий і станцію підключено.` }}</p>
  </section>
</template>

<style scoped>
.chart-card { --plot-grow: calc(var(--grow, 0px) / 2); display: flex; flex-direction: column; gap: 10px; padding: 20px 22px; }
.head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
.tools { display: flex; flex-wrap: wrap; align-items: center; gap: 16px; }
.key { display: flex; flex-wrap: wrap; gap: 14px; font-size: 13px; color: var(--text-2); }
.key span { display: inline-flex; align-items: center; gap: 6px; }
.ln { width: 14px; height: 3px; border-radius: 2px; }
.sq { width: 10px; height: 10px; border-radius: 2px; }
.sq.off { width: 12px; height: 12px; background: var(--band); border: 1px solid var(--line-2); }
.sq.unseen { width: 12px; height: 12px; background: repeating-linear-gradient(135deg, color-mix(in srgb, var(--muted) 60%, transparent) 0 2px, transparent 2px 5px); }
/* The mockup's small period switch: dark well, the chosen one raised. */
.seg.small { padding: 3px; border-radius: 10px; background: var(--bg); }
.seg.small button { min-height: 34px; padding: 0 10px; border-radius: 7px; font-size: 13px; font-weight: 600; color: var(--text-2); white-space: nowrap; }
.seg.small button[aria-pressed='true'] { background: var(--raised); color: var(--text); }
p { margin: 0; }
</style>
