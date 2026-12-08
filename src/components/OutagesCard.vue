<script lang="ts">
import type { Outage } from '../devices/core/history'
import { clock, formatDuration } from '../devices/core/runway'

const kwh = (v: number) => v.toFixed(2).replace('.', ',')

/** "сьогодні", "вчора" or a date, so a bare time never means another day. */
export function day(t: number, nowMs: number): string {
  const midnight = (ms: number) => new Date(ms).setHours(0, 0, 0, 0)
  const days = Math.round((midnight(nowMs) - midnight(t)) / 86_400_000)
  if (days === 0) return 'сьогодні'
  if (days === 1) return 'вчора'
  return DATE.format(t)
}
const DATE = new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'long' })

/** One row of the card: when and how long, and what it took from the battery. */
export function outageLine(o: Outage, nowMs: number): { when: string; used: string } {
  const from = day(o.start, nowMs)
  const start = clock(new Date(o.start))
  let when = `${from} з ${start} · триває ${formatDuration(o.minutes)}`
  if (o.end !== null) {
    const to = day(o.end, nowMs)
    when = `${from} ${start}–${to === from ? '' : `${to} `}${clock(new Date(o.end))} · ${formatDuration(o.minutes)}`
  }
  // As the draw line of «Потоки енергії»: what the battery gave, to the appliances and to the station itself.
  const energy =
    o.ownKWh === null
      ? `витрачено ${kwh(o.usedKWh)} kWh`
      : `з батареї ${kwh(o.usedKWh + o.ownKWh)} kWh: ${kwh(o.usedKWh)} приладам, ~${kwh(o.ownKWh)} — на саму станцію`
  return {
    when: when[0].toUpperCase() + when.slice(1),
    used: `${energy} · ${Math.round(o.socFrom)} → ${Math.round(o.socTo)} %`,
  }
}
</script>

<script setup lang="ts">
// No props: reads the history of the app-wide station.
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { outages } from '../devices/core/history'
import { useStation } from '../devices/core/stations'
import { historyRange } from './HistoryView.vue'

const { driver, history } = useStation()

const now = ref(Date.now())
let tick = 0
onMounted(() => (tick = window.setInterval(() => (now.value = Date.now()), 60_000)))
onUnmounted(() => clearInterval(tick))

const rows = computed(() =>
  outages(history.value, now.value, driver.capacityWh)
    .slice(0, 3)
    .map((o) => ({ key: o.start, ...outageLine(o, now.value) })),
)
</script>

<template>
  <section class="card" aria-labelledby="outages-h">
    <div class="head">
      <h2 id="outages-h">Останні відключення</h2>
      <a href="#history" @click="historyRange = 'week'">Уся історія</a>
    </div>
    <div v-for="r in rows" :key="r.key" class="row">
      <span>{{ r.when }}</span><span class="used">{{ r.used }}</span>
    </div>
    <p v-if="!rows.length" class="muted empty">Відключень за тиждень не було (або сайт тоді був закритий).</p>
  </section>
</template>

<style scoped>
.head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 10px; }
.head h2 { font-size: 18px; font-weight: 700; }
.head a { min-height: 44px; display: inline-flex; align-items: center; font-size: 14px; font-weight: 600; text-decoration: none; }
.row { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 12px; padding: 12px 0; font-size: 15px; }
.row + .row { border-top: 1px solid var(--line); }
.used { color: var(--text-2); }
.empty { margin: 4px 0 0; font-size: 15px; }
</style>
