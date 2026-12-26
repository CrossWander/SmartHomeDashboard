<script setup lang="ts">
// «Енергія»: what the station gave in seven days, a bar a day, and one day in figures — today until another is picked.
import { computed, ref } from 'vue'
import { dayName, kwh, useMinute } from '../../components/energy/shared'
import { cap } from '../../components/scheduleCompact'
import { dailyEnergy } from '../../devices/core/history'
import { formatDuration } from '../../devices/core/runway'
import { useStation } from '../../devices/core/stations'
import { locale } from '../../i18n/lang'
import { num, tr } from '../../i18n/tr'

const { history, status, live } = useStation()
const now = useMinute()
const days = computed(() => dailyEnergy(history.value, now.value).reverse())
const picked = ref<number | null>(null)
const day = computed(() => days.value.find((d) => d.day === picked.value) ?? days.value.at(-1)!)
const total = computed(() => (days.value.some((d) => d.recordedMin) ? days.value.reduce((a, d) => a + d.outKWh, 0) : null))

const SHORT = new Intl.DateTimeFormat(locale, { weekday: 'short' })
const bars = computed(() => {
  const top = Math.max(...days.value.map((d) => d.outKWh)) || 1
  return days.value.map((d) => ({
    d,
    name: cap(SHORT.format(d.day)),
    value: d.recordedMin ? num(d.outKWh, 1) : '—',
    height: d.recordedMin ? `${Math.max(6, (d.outKWh / top) * 100)}%` : '18%',
    about: `${dayName(d.day, now.value)}: ${d.recordedMin ? tr`віддала ${kwh(d.outKWh)}` : tr`немає даних`}`,
  }))
})
const rows = computed(() => {
  const d = day.value
  return [
    { k: tr`Віддала станція`, v: d.recordedMin ? kwh(d.outKWh) : '—', dot: 'var(--accent)' },
    { k: tr`Прийняла`, v: d.recordedMin ? kwh(d.inKWh) : '—', dot: 'var(--ok-fill)' },
    { k: tr`Без світла`, v: d.recordedMin || d.offMin ? formatDuration(d.offMin) : '—', dot: 'var(--warn-fill)' },
  ]
})
</script>

<template>
  <section class="card" aria-labelledby="week-h">
    <div class="head"><h2 id="week-h">{{ tr`Енергія` }}</h2><span class="side">{{ tr`за 7 днів` }}</span></div>
    <p class="total">
      <b>{{ total === null ? '—' : num(total, 2) }}</b> <span v-if="total !== null" class="u">kWh</span> <span class="tag">{{ tr`віддала станція` }}</span>
      <span v-if="live && status" class="tag"><i class="dot" />{{ tr`${status.outTotal} W зараз` }}</span>
    </p>
    <div class="bars" data-grows>
      <button v-for="b in bars" :key="b.d.day" type="button" :class="{ none: !b.d.recordedMin }" :aria-pressed="b.d === day" :aria-label="b.about" :title="b.about" @click="picked = b.d.day">
        <span class="col"><small>{{ b.value }}</small><i :style="{ height: b.height }" /></span>
        <span class="name">{{ b.name }}</span>
      </button>
    </div>
    <div class="day">
      <p><b>{{ dayName(day.day, now) }}</b><span>{{ day.recordedMin ? tr`записано ${formatDuration(day.recordedMin)}` : tr`немає даних` }}</span></p>
      <p v-for="(r, i) in rows" :key="i"><span><i class="dot" :style="{ background: r.dot }" />{{ r.k }}</span><b>{{ r.v }}</b></p>
    </div>
  </section>
</template>

<style scoped>
.card { container-type: inline-size; padding: 20px; }
.head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 10px; }
h2 { font-size: 17px; font-weight: 620; }
.side { font-size: 13px; color: var(--muted); }
.total { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 8px; margin: 8px 0 0; }
.total b { font: 660 40px/1.1 var(--display); letter-spacing: -0.03em; }
.u { font-size: 16px; color: var(--muted); }
.tag { padding: 5px 10px; border-radius: 999px; background: var(--surface-3); color: var(--text-2); font-size: 12px; line-height: 1.3; }
.dot { display: inline-block; flex: none; width: 8px; height: 8px; margin-right: 7px; border-radius: 50%; background: var(--ok-fill); }

.bars { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 8px; margin-top: 14px; }
.bars button { display: flex; flex-direction: column; gap: 8px; min-width: 0; padding: 0; border-radius: 9px; background: transparent; color: var(--muted); font-weight: 400; }
.col { display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 5px; width: 100%; height: calc(132px + var(--grow, 0px)); }
.col small { font-size: 11px; }
/* The value over it takes 18 px of the column: a bar of 100 % ends under it. */
.col i { flex: 0 1 auto; width: 100%; border-radius: 9px; background: color-mix(in srgb, var(--accent) 38%, var(--surface-solid)); }
.none i { background: repeating-linear-gradient(135deg, var(--track) 0 5px, transparent 5px 10px); }
button:hover i { filter: brightness(1.12); }
.name { width: 100%; font-size: 12px; text-align: center; }
.bars button[aria-pressed='true'] { color: var(--text); font-weight: 650; }
.bars button[aria-pressed='true']:not(.none) i { background: linear-gradient(180deg, color-mix(in srgb, var(--accent) 78%, var(--text)), var(--accent)); }
.bars button[aria-pressed='true'].none i { box-shadow: inset 0 0 0 1px var(--accent); }

.day { margin-top: 12px; padding-top: 8px; border-top: 1px solid var(--line); }
.day p { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 0 10px; margin: 0; padding: 5px 0; font-size: 14px; color: var(--text-2); }
.day p:first-child span { font-size: 12px; color: var(--muted); }
.day b { font-weight: 620; color: var(--text); }

@container (min-width: 560px) { .col { height: calc(160px + var(--grow, 0px)); } }
/* A narrow card: the bars as close as they can be hit. */
@container (max-width: 360px) { .bars { gap: 5px; } .col { height: calc(104px + var(--grow, 0px)); } }
</style>
