<script setup lang="ts">
// «Графік відключень»: the DTEK schedule of the queue set in «Налаштування», as two strips (today, tomorrow) and
// the next changes. An outage is a full-height amber bar, power a thin green line: the height tells them apart
// without the colour. Past half hours are dimmed; a tick marks now. Nothing without a queue.
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { clock, dayClock } from '../devices/core/runway'
import { dayRuns, nextChanges, onHours, useSchedule } from '../devices/core/schedule'

const { queue, days, fetched, state } = useSchedule()

const now = ref(Date.now())
let tick = 0
onMounted(() => (tick = window.setInterval(() => (now.value = Date.now()), 60_000)))
onUnmounted(() => clearInterval(tick))

const pad = (n: number) => String(n).padStart(2, '0')
const hm = (min: number) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}` // 1440 → "24:00"
const key = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const hours = (h: number) => String(h).replace('.', ',')

const rows = computed(() => {
  const d = new Date(now.value)
  const half = Math.floor((d.getHours() * 60 + d.getMinutes()) / 30)
  return [
    { name: 'Сьогодні', day: d, now: half },
    { name: 'Завтра', day: new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1), now: -1 },
  ].map((r) => {
    const cells = days.value[key(r.day)]
    const runs = cells ? dayRuns(cells, r.now) : []
    const off = dayRuns(cells ?? []).filter((x) => !x.on).map((x) => `${hm(x.from)}–${hm(x.to)}`)
    return {
      name: r.name,
      label: cells ? `${r.name} · світло ${hours(onHours(cells))} год` : `${r.name} · графіка ще немає`,
      aria: off.length ? `${r.name} без світла ${off.join(', ')}` : `${r.name} світло весь день`,
      runs,
      nowPct: r.now >= 0 ? ((d.getHours() * 60 + d.getMinutes()) / 1440) * 100 : null,
    }
  })
})

// With no day to draw: loading, failed, or no such queue — never «графіка ще немає» for a file that did not come.
const problem = computed(() => {
  if (state.value === 'no-queue') return `У графіку ДнЕМ немає черги ${queue.value}.`
  if (rows.value.some((r) => r.runs.length)) return ''
  if (state.value === 'error') return 'Не вдалося завантажити графік. Спробую знову за 15 хв.'
  return fetched.value ? '' : 'Завантажую графік…'
})

const changes = computed(() =>
  nextChanges(days.value, now.value).map(
    (c) => `${dayClock(c.at, now.value)} — ${c.on ? 'світло' : 'без світла'}${c.until ? ` до ${dayClock(c.until, now.value)}` : ', далі графіка ще немає'}`,
  ),
)
</script>

<template>
  <section v-if="queue" class="card stack" aria-labelledby="sch-h">
    <div class="head">
      <h2 id="sch-h">Графік відключень · черга {{ queue }}</h2>
      <span v-if="fetched" class="when">оновлено {{ clock(new Date(fetched)) }}</span>
    </div>
    <p v-if="problem" class="problem">{{ problem }}</p>
    <div v-else>
      <div v-for="r in rows" :key="r.name" class="day">
        <div class="label">{{ r.label }}</div>
        <div v-if="r.runs.length" class="strip" role="img" :aria-label="r.aria">
          <span
            v-for="x in r.runs"
            :key="x.from"
            :class="[x.on ? 'on' : 'off', { past: x.past }]"
            :style="{ width: `${((x.to - x.from) / 1440) * 100}%` }"
            :title="`${hm(x.from)}–${hm(x.to)} · ${x.on ? 'світло' : 'без світла'}`"
          />
          <i v-if="r.nowPct !== null" class="now" :style="{ left: `${r.nowPct}%` }" />
        </div>
      </div>
      <div class="hours" aria-hidden="true"><span>0</span><span>6</span><span>12</span><span>18</span><span>24</span></div>
    </div>
    <ul v-if="changes.length" class="next">
      <li v-for="c in changes" :key="c">{{ c }}</li>
    </ul>
  </section>
</template>

<style scoped>
.head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 4px 12px; }
.head h2 { font-size: 18px; font-weight: 700; }
.when { font-size: 13px; color: var(--muted); }
.problem { margin: 0; font-size: 15px; color: var(--text-2); }
.day + .day { margin-top: 12px; }
.label { font-size: 14px; color: var(--text-2); margin-bottom: 6px; }
.strip { position: relative; display: flex; align-items: center; height: 16px; }
.strip span { height: 4px; border-radius: 2px; }
.strip .off { height: 16px; background: var(--warn); }
.strip .on { background: var(--ok); }
.strip .past { opacity: 0.35; }
.now { position: absolute; top: -3px; bottom: -3px; width: 2px; margin-left: -1px; border-radius: 1px; background: var(--text); }
.hours { display: flex; justify-content: space-between; margin-top: 6px; font-size: 12px; color: var(--muted); font-variant-numeric: tabular-nums; }
.next { margin: 0; padding: 0; list-style: none; display: grid; gap: 4px; font-size: 15px; color: var(--text-2); }
</style>
