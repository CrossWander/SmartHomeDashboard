<script setup lang="ts">
// «Світло по годинах», compact (mockup schedule-sizes.png): the light now and until when, the charge now and then, today a
// bar an hour — as high as the charge, in the colour of the light by the schedule — and the nearest trouble in a line.
import { computed } from 'vue'
import { chargeWhy, compactStatus, dayPos, scheduleProblem, seenNote } from '../../components/scheduleCompact'
import { useHouseForecast } from '../../components/useHouseForecast'
import { clock } from '../../devices/core/runway'
import { lightAt, useSchedule } from '../../devices/core/schedule'
import type { Station } from '../../devices/core/station'
import HalcyonIcon from './HalcyonIcon.vue'

const props = defineProps<{ stations: Station[]; askQueue?: boolean }>()
const { queue, days, fetched, state } = useSchedule()
const { now, batteries, f, limit } = useHouseForecast(() => props.stations)

const today = computed(() => f.value.days[0])
const problem = computed(() => scheduleProblem(state.value, queue.value, !!fetched.value, !!today.value))
const status = computed(() => compactStatus(f.value, now.value))
const why = computed(() => chargeWhy(f.value.charge, props.stations.some((st) => st.deviceName.value), props.stations.length > 1) || seenNote(batteries.value, now.value))
// Emergency outages switch the schedule off: with today's hours shown, those the file declares are tomorrow's.
const warns = computed(() => {
  const emergency = state.value === 'emergency' && lightAt(days.value, new Date(now.value).setHours(24, 0, 0, 0)) === null
  return [status.value.warn, emergency ? 'На завтра оголошено екстрені відключення — світло можуть вимкнути будь-коли.' : null].filter((w) => w !== null)
})

const pad = (h: number) => String(h).padStart(2, '0')
const bars = computed(() =>
  today.value.hours.map((h, i) => {
    const fore = h.t > now.value
    const charge = h.soc === null ? (fore ? 'заряд не рахую' : 'немає даних про заряд') : `${fore ? '≈ ' : ''}${h.soc} %${h.empty ? ', станція розряджена' : ''}`
    return { t: h.t, soc: h.soc, cls: { off: !h.light, fore, none: h.soc === null }, title: `${pad(i)}:00 — ${h.light ? 'світло є' : 'без світла'}, ${charge}` }
  }),
)
const pos = (t: number) => dayPos(t, today.value.start)
const drawn = computed(() => `Сьогодні по годинах. ${today.value.outages.map((o) => o.title).join(', ') || 'Відключень немає'}.`)
</script>

<template>
  <section v-if="queue || askQueue" class="card" aria-labelledby="sch-h">
    <div class="head">
      <h2 id="sch-h">Світло по годинах</h2>
      <a v-if="queue" class="side" href="#site" title="Змінити чергу">черга {{ queue }}<span v-if="fetched" class="when"> · оновлено {{ clock(new Date(fetched)) }}</span></a>
    </div>
    <p v-if="!queue" class="say">Вкажіть свою чергу в <a href="#site">Налаштуваннях</a> — тут з’явиться світло по годинах і заряд станції.</p>
    <p v-else-if="problem" class="say">{{ problem }}</p>
    <template v-else>
      <div class="state">
        <b>{{ status.title }}</b>
        <span v-if="status.pill" class="pill" :class="{ bad: !status.pill.ok }">{{ status.pill.text }}</span>
      </div>
      <div class="day">
        <div class="plot" role="img" :aria-label="drawn">
          <i v-for="o in today.outages" :key="o.from" class="band" :style="{ left: `${pos(o.from)}%`, width: `${pos(o.to) - pos(o.from)}%` }" />
          <i v-for="b in bars" :key="b.t" class="bar" :class="b.cls" :style="b.soc === null ? undefined : { height: `${b.soc}%` }" :title="b.title" />
          <i v-if="limit !== null" class="limit" :style="{ bottom: `${limit}%` }" />
          <i class="now" :style="{ left: `${pos(now)}%` }" />
        </div>
        <div class="axis" aria-hidden="true"><span v-for="h in 8" :key="h" :style="{ gridColumn: (h - 1) * 3 + 1 }">{{ pad((h - 1) * 3) }}</span></div>
      </div>
      <p v-for="w in warns" :key="w" class="warn"><HalcyonIcon name="alert" :size="15" />{{ w }}</p>
      <p v-if="why" class="why">{{ why }}</p>
    </template>
  </section>
</template>

<style scoped>
.card { container-type: inline-size; display: flex; flex-direction: column; gap: 10px; padding: 16px 18px; }
.head, .state { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 8px; }
h2 { font-size: 15px; font-weight: 620; }
/* The queue is changed in «Налаштування»: a finger has the height of a button to hit. */
.side { padding: 14px 0; margin: -14px 0; font-size: 12px; color: var(--muted); text-decoration: none; }
.side:hover { color: var(--text); }
.when { display: none; }
.state b { font-size: clamp(17px, 5.9cqi, 20px); font-weight: 660; letter-spacing: -0.01em; } /* smaller in a narrow card: in one row with the charge */
.pill { padding: 4px 10px; border-radius: 999px; background: var(--ok-bg); color: var(--ok); font-size: 13px; font-weight: 620; white-space: nowrap; }
.pill.bad { background: var(--warn-bg); color: var(--warn); }
.say, .warn, .why { margin: 0; }
.say { font-size: 14px; color: var(--text-2); }
.warn { display: flex; gap: 6px; font-size: 13px; font-weight: 560; color: var(--warn); }
.warn svg { margin-top: 2px; }
.why { font-size: 12px; color: var(--muted); }

.day { display: flex; flex-direction: column; gap: 4px; margin-top: 8px; }
.plot, .axis { display: grid; grid-template-columns: repeat(24, minmax(0, 1fr)); }
.plot { position: relative; align-items: end; height: 52px; }
.band, .limit, .now { position: absolute; pointer-events: none; }
.band { top: -4px; bottom: 0; border-radius: 6px; background: var(--band); }
.bar { --c: var(--ok-fill); position: relative; min-height: 2px; margin: 0 1.5px; border-radius: 4px 4px 0 0; background: color-mix(in srgb, var(--c) 85%, transparent); }
.bar.off { --c: var(--warn-fill); }
/* Ahead: pale and dashed, a forecast. */
.bar.fore { border: 1px dashed var(--c); border-radius: 4px; background: color-mix(in srgb, var(--c) 28%, transparent); }
/* No charge to draw: hatched the whole height — grey for the hours nobody recorded, ahead in the colour of the light. */
.bar.none { --h: var(--muted); height: 100%; border: 0; border-radius: 4px; opacity: 0.35; background: repeating-linear-gradient(135deg, var(--h) 0 2px, transparent 2px 6px); }
.bar.none.fore { --h: var(--c); opacity: 0.6; }
.limit { left: 0; right: 0; border-top: 1px dashed var(--err-fill); opacity: 0.7; }
.now { top: -8px; bottom: -2px; width: 2px; margin-left: -1px; border-radius: 1px; background: var(--text); }
.axis span { justify-self: center; font-size: 11px; line-height: 14px; color: var(--muted); white-space: nowrap; }
.axis span:nth-child(even) { display: none; }

@container (max-width: 335px) { .pill { padding: 4px 8px; font-size: 12px; } }
/* A wide card: every third hour is named, and when the schedule was read. */
@container (min-width: 560px) {
  .when, .axis span:nth-child(even) { display: inline; }
  .plot { height: 60px; }
  .bar { margin: 0 3px; }
}
</style>
