<script lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { outages, type Outage } from '../devices/core/history'
import { clock, formatDuration } from '../devices/core/runway'
import { useStation } from '../devices/core/stations'
import { locale } from '../i18n/lang'
import { num, tr } from '../i18n/tr'

const kwh = (v: number) => num(v, 2)

/** "сьогодні", "вчора" or a date, so a bare time never means another day. */
export function day(t: number, nowMs: number): string {
  const midnight = (ms: number) => new Date(ms).setHours(0, 0, 0, 0)
  const days = Math.round((midnight(nowMs) - midnight(t)) / 86_400_000)
  if (days === 0) return tr`сьогодні`
  if (days === 1) return tr`вчора`
  return DATE.format(t)
}
const DATE = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' })

/**
 * An outage in parts. kwh: all the battery gave; split: as the draw line of «Потоки енергії», to the appliances and to
 * the station itself — while its own share is not counted, kwh is the appliances' and says so; with the site closed for
 * a part of the outage the two are not told apart.
 */
export function outageParts(o: Outage, nowMs: number) {
  const from = day(o.start, nowMs)
  const start = clock(new Date(o.start))
  const long = formatDuration(o.minutes)
  const to = o.end === null ? from : day(o.end, nowMs)
  const when = o.end === null ? tr`${from} з ${start}¦початок` : `${from} ${start}–${to === from ? '' : `${to} `}${clock(new Date(o.end))}`
  return {
    when: when[0].toUpperCase() + when.slice(1),
    long: o.end === null ? tr`триває ${long}` : long,
    soc: `${Math.round(o.socFrom)} → ${Math.round(o.socTo)} %`,
    kwh: `${kwh(o.usedKWh + (o.ownKWh ?? 0))} kWh`,
    split: o.mixed ? tr`приладам і самій станції` : o.ownKWh === null ? tr`лише приладам` : tr`${kwh(o.usedKWh)} приладам, ~${kwh(o.ownKWh)} — на саму станцію`,
    going: o.end === null,
  }
}

/** One row of the card: when and how long, and what it took from the battery. */
export function outageLine(o: Outage, nowMs: number): { when: string; used: string } {
  const p = outageParts(o, nowMs)
  return { when: `${p.when} · ${p.long}`, used: `${o.ownKWh === null ? tr`витрачено ${p.kwh}` : tr`з батареї ${p.kwh}: ${p.split}`} · ${p.soc}` }
}

/** The last three outages the block's station saw, and the time they are told at. */
export function useOutages() {
  const { driver, history } = useStation()
  const now = ref(Date.now())
  let tick = 0
  onMounted(() => (tick = window.setInterval(() => (now.value = Date.now()), 60_000)))
  onUnmounted(() => clearInterval(tick))
  return { now, last: computed(() => outages(history.value, now.value, driver.capacityWh).slice(0, 3)) }
}
</script>

<script setup lang="ts">
// No props: reads the history of the app-wide station.
import { historyRange } from './HistoryView.vue'

const { last, now } = useOutages()
const rows = computed(() => last.value.map((o) => ({ key: o.start, ...outageLine(o, now.value) })))
</script>

<template>
  <section class="card" aria-labelledby="outages-h">
    <div class="head">
      <h2 id="outages-h">{{ tr`Останні відключення` }}</h2>
      <a href="#history" @click="historyRange = 'week'">{{ tr`Уся історія` }}</a>
    </div>
    <div v-for="r in rows" :key="r.key" class="row">
      <span>{{ r.when }}</span><span class="used">{{ r.used }}</span>
    </div>
    <p v-if="!rows.length" class="muted empty">{{ tr`Відключень за тиждень не було (або сайт тоді був закритий).` }}</p>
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
