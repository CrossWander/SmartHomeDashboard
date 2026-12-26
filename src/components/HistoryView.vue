<script lang="ts">
import { ref } from 'vue'

/** The period «Історія» shows; «Уся історія» on the outages card opens the week. */
export const historyRange = ref<'day' | 'week'>('day')
</script>

<script setup lang="ts">
import { computed, onMounted, onUnmounted } from 'vue'
import { downsample, historyCsv, lastBefore, outages, stamp, tickLabel } from '../devices/core/history'
import { clock, formatDuration } from '../devices/core/runway'
import { useStation } from '../devices/core/stations'
import { num, tr } from '../i18n/tr'
import LineChart, { type Series } from './LineChart.vue'

const { history, id } = useStation()

const DAY = 24 * 3600_000
const now = ref(Date.now())
let tick = 0
onMounted(() => (tick = window.setInterval(() => (now.value = Date.now()), 60_000)))
onUnmounted(() => clearInterval(tick))

const hover = ref<number | null>(null)
const week = computed(() => historyRange.value === 'week')
const from = computed(() => now.value - (week.value ? 7 : 1) * DAY)
// The minutes of the period, for the sums and the table. A week of them is drawn as 10-minute averages, as on the
// station's chart: it looks the same and stays light; a gap then has to be longer to break the line.
const minutes = computed(() => history.value.filter((p) => p.t >= from.value))
const points = computed(() => (week.value ? downsample(minutes.value, 10) : minutes.value))
const gapMs = computed(() => (week.value ? 25 * 60_000 : undefined))
const before = computed(() => lastBefore(history.value, from.value)) // where a gap into the window began
const bands = computed(() =>
  outages(history.value, now.value)
    .map((o) => ({ from: o.start, to: o.end ?? now.value }))
    .filter((b) => b.to > from.value),
)

// Colours of the mockup, as on the station's chart: charge white, output amber, input a filled blue area.
const SOC: Series[] = [{ name: tr`Заряд`, color: 'var(--text)', value: (p) => p.soc, width: 2.5, dot: true }]
const POWER: Series[] = [
  { name: tr`Отримує`, color: 'var(--in-area)', value: (p) => p.inW, area: true },
  { name: tr`Віддає`, color: 'var(--warn-fill)', value: (p) => p.outW, width: 1.5 },
]
const wMax = computed(() => Math.max(100, Math.ceil(Math.max(0, ...points.value.map((p) => Math.max(p.outW, p.inW))) / 100) * 100))

const kWh = (key: 'outW' | 'inW') => num(minutes.value.reduce((a, p) => a + p[key], 0) / 60 / 1000, 2)

// By hour for a day, by local day for a week.
const table = computed(() => {
  const start = (t: number) => (week.value ? new Date(t).setHours(0, 0, 0, 0) : Math.floor(t / 3600_000) * 3600_000)
  const rows = new Map<number, { n: number; soc: number; outW: number; inW: number }>()
  // A day from its first whole hour: the part of the hour 24 hours ago would be a second row of the hour now.
  const first = week.value ? 0 : Math.ceil(from.value / 3600_000) * 3600_000
  for (const p of minutes.value) {
    if (p.t < first) continue
    const h = start(p.t)
    const r = rows.get(h) ?? { n: 0, soc: 0, outW: 0, inW: 0 }
    r.n++
    r.soc += p.soc
    r.outW += p.outW
    r.inW += p.inW
    rows.set(h, r)
  }
  // The label is made here once, not on every hover over the charts.
  return [...rows].map(([h, r]) => ({ h, label: week.value ? tickLabel(h, 1440) : clock(new Date(h)), soc: Math.round(r.soc / r.n), outW: Math.round(r.outW / r.n), inW: Math.round(r.inW / r.n) }))
})

// The whole stored week, a minute per row: to look at in Excel, or to keep before the browser data is cleared.
function download() {
  const url = URL.createObjectURL(new Blob([historyCsv(history.value)], { type: 'text/csv;charset=utf-8' }))
  Object.assign(document.createElement('a'), { href: url, download: `fossibot-${id.value ?? 'station'}-${stamp(Date.now()).slice(0, 10)}.csv` }).click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
</script>

<template>
  <div class="stack">
    <section class="card stack">
      <div class="head">
        <div class="title">
          <h2>{{ week ? tr`Останні 7 днів` : tr`Останні 24 години` }}</h2>
          <div class="seg small" role="group" :aria-label="tr`Період`">
            <button type="button" :aria-pressed="!week" @click="historyRange = 'day'">{{ tr`Доба` }}</button>
            <button type="button" :aria-pressed="week" @click="historyRange = 'week'">{{ tr`Тиждень` }}</button>
          </div>
        </div>
        <span class="note">{{ tr`Дані пишуться, лише поки сайт відкритий і станцію підключено.` }}</span>
      </div>
      <template v-if="points.length">
        <p v-if="bands.length" class="hatch-key"><i aria-hidden="true"></i>{{ tr`без світла` }}</p>
        <LineChart v-model:hover="hover" :label="tr`Заряд, %`" unit="%" :points="points" :series="SOC" :y-max="100" :from="from" :to="now" :bands="bands" :gap-ms="gapMs" :before="before" bridge />
        <LineChart v-model:hover="hover" :label="tr`Потужність, W`" unit="W" :points="points" :series="POWER" :y-max="wMax" :from="from" :to="now" :bands="bands" :gap-ms="gapMs" :before="before" gap-notes />
      </template>
      <p v-else class="muted">{{ tr`Ще немає даних. Підключіть станцію — перша точка з’явиться за хвилину.` }}</p>
    </section>

    <div v-if="points.length" class="grid">
      <section class="card"><div class="label">{{ week ? tr`Віддала за тиждень` : tr`Віддала за добу` }}</div><div class="big">{{ kWh('outW') }} kWh</div></section>
      <section class="card"><div class="label">{{ week ? tr`Отримала за тиждень` : tr`Отримала за добу` }}</div><div class="big">{{ kWh('inW') }} kWh</div></section>
    </div>

    <details v-if="points.length" class="card">
      <summary>{{ week ? tr`Таблиця по днях` : tr`Таблиця по годинах` }}</summary>
      <table>
        <thead><tr><th>{{ week ? tr`День` : tr`Година` }}</th><th>{{ tr`Заряд` }}</th><th>{{ tr`Віддає` }}</th><th>{{ tr`Отримує` }}</th></tr></thead>
        <tbody>
          <tr v-for="r in table" :key="r.h"><td>{{ r.label }}</td><td>{{ r.soc }} %</td><td>{{ r.outW }} W</td><td>{{ r.inW }} W</td></tr>
        </tbody>
      </table>
    </details>

    <section v-if="history.length" class="card export">
      <div>
        <h2>{{ tr`Уся записана історія` }}</h2>
        <p class="note">{{ tr`${formatDuration(history.length)} за останні 7 днів, по хвилинах — файл CSV для Excel.` }}</p>
      </div>
      <button type="button" class="ghost" @click="download">{{ tr`Завантажити CSV` }}</button>
    </section>
  </div>
</template>

<style scoped>
.head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 8px; }
.head h2 { font-size: 18px; }
.title { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; }
.seg.small { padding: 3px; border-radius: 10px; background: var(--bg); }
.seg.small button { min-height: 34px; padding: 0 12px; border-radius: 7px; font-size: 13px; font-weight: 600; color: var(--text-2); }
.seg.small button[aria-pressed='true'] { background: var(--raised); color: var(--text); }
summary { cursor: pointer; font-weight: 600; }
.export { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
.export h2 { font-size: 18px; }
.export .note { margin: 4px 0 0; }
table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 14px; }
th, td { text-align: right; padding: 4px 8px; border-bottom: 1px solid var(--line); }
th:first-child, td:first-child { text-align: left; }
th { color: var(--muted); font-weight: 500; }
/* Below 360 px the four columns fit the card with 4 px padding, and «100 %» stays on one line. */
@media (max-width: 359px) {
  th, td { padding: 4px; }
  td { white-space: nowrap; }
}
</style>
