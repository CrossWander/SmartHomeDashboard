<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { historyCsv, lastBefore, outages, stamp } from '../devices/fossibot/history'
import { clock, formatDuration } from '../devices/fossibot/runway'
import { useStation } from '../devices/fossibot/station'
import LineChart, { type Series } from './LineChart.vue'

const { history } = useStation()

const DAY = 24 * 3600_000
const now = ref(Date.now())
let tick = 0
onMounted(() => (tick = window.setInterval(() => (now.value = Date.now()), 60_000)))
onUnmounted(() => clearInterval(tick))

const hover = ref<number | null>(null)
const points = computed(() => history.value.filter((p) => p.t >= now.value - DAY))
const before = computed(() => lastBefore(history.value, now.value - DAY)) // where a gap into the window began
const bands = computed(() =>
  outages(history.value, now.value)
    .map((o) => ({ from: o.start, to: o.end ?? now.value }))
    .filter((b) => b.to > now.value - DAY),
)

// Colours of the mockup, as on the station's chart: charge white, output amber, input a filled blue area.
const SOC: Series[] = [{ name: 'Заряд', color: '#ECEEF1', value: (p) => p.soc, width: 2.5, dot: true }]
const POWER: Series[] = [
  { name: 'Отримує', color: '#2C4A75', value: (p) => p.inW, area: true },
  { name: 'Віддає', color: '#F2B84B', value: (p) => p.outW, width: 1.5 },
]
const wMax = computed(() => Math.max(100, Math.ceil(Math.max(0, ...points.value.map((p) => Math.max(p.outW, p.inW))) / 100) * 100))

const kWh = (key: 'outW' | 'inW') => (points.value.reduce((a, p) => a + p[key], 0) / 60 / 1000).toFixed(2).replace('.', ',')

const hourly = computed(() => {
  const rows = new Map<number, { n: number; soc: number; outW: number; inW: number }>()
  for (const p of points.value) {
    const h = Math.floor(p.t / 3600_000) * 3600_000
    const r = rows.get(h) ?? { n: 0, soc: 0, outW: 0, inW: 0 }
    r.n++
    r.soc += p.soc
    r.outW += p.outW
    r.inW += p.inW
    rows.set(h, r)
  }
  // The hour label is made here once, not on every hover over the charts.
  return [...rows].map(([h, r]) => ({ h, label: clock(new Date(h)), soc: Math.round(r.soc / r.n), outW: Math.round(r.outW / r.n), inW: Math.round(r.inW / r.n) }))
})

// The whole stored week, a minute per row: to look at in Excel, or to keep before the browser data is cleared.
function download() {
  const url = URL.createObjectURL(new Blob([historyCsv(history.value)], { type: 'text/csv;charset=utf-8' }))
  Object.assign(document.createElement('a'), { href: url, download: `fossibot-${stamp(Date.now()).slice(0, 10)}.csv` }).click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
</script>

<template>
  <div class="stack">
    <section class="card stack">
      <div class="head">
        <h2>Останні 24 години</h2>
        <span class="note">Дані пишуться, лише поки сайт відкритий і станцію підключено.</span>
      </div>
      <template v-if="points.length">
        <p v-if="bands.length" class="hatch-key"><i aria-hidden="true"></i>без світла</p>
        <LineChart v-model:hover="hover" label="Заряд, %" unit="%" :points="points" :series="SOC" :y-max="100" :from="now - DAY" :to="now" :bands="bands" :before="before" bridge />
        <LineChart v-model:hover="hover" label="Потужність, W" unit="W" :points="points" :series="POWER" :y-max="wMax" :from="now - DAY" :to="now" :bands="bands" :before="before" gap-notes />
      </template>
      <p v-else class="muted">Ще немає даних. Підключіть станцію — перша точка з’явиться за хвилину.</p>
    </section>

    <div v-if="points.length" class="grid">
      <section class="card"><div class="label">Віддала за добу</div><div class="big">{{ kWh('outW') }} kWh</div></section>
      <section class="card"><div class="label">Отримала за добу</div><div class="big">{{ kWh('inW') }} kWh</div></section>
    </div>

    <details v-if="points.length" class="card">
      <summary>Таблиця по годинах</summary>
      <table>
        <thead><tr><th>Година</th><th>Заряд</th><th>Віддає</th><th>Отримує</th></tr></thead>
        <tbody>
          <tr v-for="r in hourly" :key="r.h"><td>{{ r.label }}</td><td>{{ r.soc }} %</td><td>{{ r.outW }} W</td><td>{{ r.inW }} W</td></tr>
        </tbody>
      </table>
    </details>

    <section v-if="history.length" class="card export">
      <div>
        <h2>Уся записана історія</h2>
        <p class="note">{{ formatDuration(history.length) }} за останні 7 днів, по хвилинах — файл CSV для Excel.</p>
      </div>
      <button type="button" class="ghost" @click="download">Завантажити CSV</button>
    </section>
  </div>
</template>

<style scoped>
.head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 8px; }
.head h2 { font-size: 18px; }
summary { cursor: pointer; font-weight: 600; }
.export { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
.export h2 { font-size: 18px; }
.export .note { margin: 4px 0 0; }
table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 14px; }
th, td { text-align: right; padding: 4px 8px; border-bottom: 1px solid var(--line); }
th:first-child, td:first-child { text-align: left; }
th { color: var(--muted); font-weight: 500; }
</style>
