<script setup lang="ts">
// No props: reads the minute history from useStation().
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { downsample, lastBefore, outages } from '../devices/fossibot/history'
import { useStation } from '../devices/fossibot/station'
import LineChart, { type Series } from './LineChart.vue'

const { history } = useStation()

const HOUR = 3600_000
const now = ref(Date.now())
let tick = 0
onMounted(() => (tick = window.setInterval(() => (now.value = Date.now()), 60_000)))
onUnmounted(() => clearInterval(tick))

// Periods of the mockup's "Заряд і потужність" card.
const RANGES = [
  { id: 6, label: '6 год' },
  { id: 24, label: '24 год' },
  { id: 168, label: '7 днів' },
] as const
const range = ref<6 | 24 | 168>(24)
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
  const inside = history.value.filter((p) => p.t >= win.value.from && p.t <= win.value.to)
  return long.value ? downsample(inside, 10) : inside
})
const gapMs = computed(() => (long.value ? 25 * 60_000 : undefined))
// Where a gap that runs into the window began: a night or days with the station off.
const before = computed(() => lastBefore(history.value, win.value.from))

// Colours of the mockup: charge white, output amber, input a filled blue area.
const SOC: Series[] = [{ name: 'заряд', color: '#ECEEF1', value: (p) => p.soc, width: 2.5, dot: true }]
const POWER: Series[] = [
  { name: 'вхід', color: '#2C4A75', value: (p) => p.inW, area: true },
  { name: 'вихід', color: '#F2B84B', value: (p) => p.outW, width: 1.5 },
]
const wMax = computed(() => Math.max(100, Math.ceil(Math.max(0, ...points.value.map((p) => Math.max(p.outW, p.inW))) / 100) * 100))
</script>

<template>
  <section class="card chart-card" aria-labelledby="chart-h">
    <div class="head">
      <h2 id="chart-h">Заряд і потужність</h2>
      <div class="tools">
        <div class="key" aria-hidden="true">
          <span><i class="ln" style="background: #ECEEF1"></i>заряд, %</span>
          <span><i class="ln" style="background: #F2B84B"></i>вихід, W</span>
          <span><i class="sq" style="background: #2C4A75"></i>вхід, W</span>
          <span><i class="sq off"></i>без світла</span>
        </div>
        <div class="seg small" role="group" aria-label="Період">
          <button v-for="r in RANGES" :key="r.id" :aria-pressed="range === r.id" @click="range = r.id">{{ r.label }}</button>
        </div>
      </div>
    </div>

    <template v-if="points.length">
      <LineChart v-model:hover="hover" label="заряд, %" unit="%" :points="points" :series="SOC" :y-max="100" :from="win.from" :to="win.to" :bands="bands" :gap-ms="gapMs" :height="170" :legend="false" :before="before" bridge />
      <LineChart v-model:hover="hover" label="потужність, W" unit="W" :points="points" :series="POWER" :y-max="wMax" :from="win.from" :to="win.to" :bands="bands" :gap-ms="gapMs" :height="140" :legend="false" :before="before" gap-notes />
    </template>
    <p v-else class="muted">За цей період ще немає даних — вони пишуться, лише поки сайт відкритий і станцію підключено.</p>
  </section>
</template>

<style scoped>
.chart-card { display: flex; flex-direction: column; gap: 10px; padding: 20px 22px; }
.head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
.tools { display: flex; flex-wrap: wrap; align-items: center; gap: 16px; }
.key { display: flex; flex-wrap: wrap; gap: 14px; font-size: 13px; color: var(--text-2); }
.key span { display: inline-flex; align-items: center; gap: 6px; }
.ln { width: 14px; height: 3px; border-radius: 2px; }
.sq { width: 10px; height: 10px; border-radius: 2px; }
.sq.off { width: 12px; height: 12px; background: #1C2027; border: 1px solid #333842; }
/* The mockup's small period switch: dark well, the chosen one raised. */
.seg.small { padding: 3px; border-radius: 10px; background: var(--bg); }
.seg.small button { min-height: 34px; padding: 0 10px; border-radius: 7px; font-size: 13px; font-weight: 600; color: var(--text-2); white-space: nowrap; }
.seg.small button[aria-pressed='true'] { background: var(--raised); color: var(--text); }
p { margin: 0; }
</style>
