<script setup lang="ts">
// «Світло по годинах» with a choice of shows (mockups schedule-sizes.png, schedule-shows.png): the frame around the picture
// of the show. Compact: the light now and until when, the charge now and then, the nearest trouble. Normal: the forecast in
// words, numbers on the picture, a card an outage. Full: today as the stations saw it, tomorrow, and all the site's own card
// says. Folded (not compact), the state alone; one setting with the site's own card.
import { computed, ref, useId, watch } from 'vue'
import { clock } from '../../devices/core/runway'
import type { Station } from '../../devices/core/station'
import HalcyonIcon from '../../skins/halcyon/HalcyonIcon.vue'
import { cap, compactStatus, dayEndOf } from '../scheduleCompact'
import { scheduleFolded } from '../scheduleFolded'
import CalmDay from './calm/CalmDay.vue'
import ChargePlans from './ChargePlans.vue'
import FactWeek from './FactWeek.vue'
import QueueForm from './QueueForm.vue'
import ReturnAsk from './ReturnAsk.vue'
import ScheduleLegend from './ScheduleLegend.vue'
import { SHOWS } from './shows'
import type { LegendKey, Size } from './types'
import { useScheduleDay } from './useScheduleDay'
import { tr } from '../../i18n/tr'

const props = defineProps<{ stations: Station[]; askQueue?: boolean; show: string; size: Size; calm: string }>()
const { queue, fetched, now, f, limit, plans, offPlan, asks, dayIdx, view, fact, factToday, problem, why, note: seenOrWhy, nowTag, footnote, noTomorrow, emergency, quiet: calmToday, due } = useScheduleDay(() => props.stations)
const id = useId()

const compact = computed(() => props.size === 'compact')
const full = computed(() => props.size === 'full')
const folded = computed(() => !compact.value && scheduleFolded.value)
const editing = ref(false)
const asking = computed(() => !queue.value || (editing.value && !folded.value))

const drawn = computed(() => SHOWS.find((s) => s.id === props.show) ?? SHOWS[0])
// Only full has the switch to tomorrow.
const day = computed(() => (full.value ? view.value : f.value.days[0]))
watch(full, () => (dayIdx.value = 0))
const status = computed(() => compactStatus(f.value, now.value))
/** What the picture of a calm day says; null on another, and with no picture picked. */
const quiet = computed(() => (props.calm === 'none' ? null : calmToday.value))

const picture = computed(() => ({
  day: day.value, now: now.value, f: f.value, limit: limit.value, status: status.value, size: props.size, nowTag: nowTag.value, offPlan: offPlan.value,
  fact: full.value ? factToday.value : fact.value,
}))
// A card an outage; a show that says it in its own rows has in full only the day picked there: the other day's are cards.
const needs = computed(() => {
  if (compact.value) return []
  if (!drawn.value.ownNeeds) return f.value.needs
  return full.value ? f.value.needs.filter((n) => n.to <= day.value.start || n.from >= dayEndOf(day.value.start)) : []
})
// The footnote of full says when an old charge was seen; elsewhere it stands on its own.
const note = computed(() => (full.value ? why.value : seenOrWhy.value))
/** The advice about the nearest trouble: without its time where the picture's own line has just said it. */
const advice = computed(() => {
  const { warn, short } = status.value
  return short && quiet.value?.only === short.from ? cap(short.tip) : warn
})
const warns = computed(() => [compact.value ? advice.value : null, emergency.value].filter((w) => w !== null))

const FACT: Record<string, LegendKey> = { off: 'factOff', on: 'factOn', unseen: 'factUnseen' }
const legend = computed(() => {
  const hours = day.value.hours
  const [off, fore] = [day.value.outages.length > 0, hours.some((h) => h.soc !== null && h.t > now.value)]
  const there: Partial<Record<LegendKey, boolean>> = {
    on: hours.some((h) => h.light),
    off, band: off,
    charge: hours.some((h) => h.soc !== null && h.t <= now.value),
    fore, foreLine: fore,
    none: hours.some((h) => h.soc === null && h.light !== null),
    limit: limit.value !== null,
  }
  if (!drawn.value.legend.length) return []
  const seenKinds = new Set(factToday.value?.segments.map((g) => FACT[g.kind]))
  return [...drawn.value.legend.filter((k) => there[k] !== false), ...(day.value.unknown && drawn.value.legend.includes('on') ? ['unknown' as const] : []), ...Object.values(FACT).filter((k) => seenKinds.has(k))]
})
</script>

<template>
  <section v-if="queue || askQueue" class="card" :class="size" :aria-labelledby="id">
    <div v-if="compact" class="head">
      <h2 :id="id">{{ tr`Світло по годинах` }}</h2>
      <a v-if="queue" class="side" href="#site" :title="tr`Змінити чергу`">{{ tr`черга ${queue}` }}<span v-if="fetched" class="when">{{ ' ' }}{{ tr`· оновлено ${clock(new Date(fetched))}` }}</span></a>
    </div>
    <div v-else class="head">
      <h2 :id="id">{{ queue ? tr`Світло і заряд по годинах · черга ${queue}` : tr`Графік відключень ДТЕК` }}</h2>
      <div v-if="queue && !folded" class="tools">
        <span v-if="fetched" class="read">{{ tr`графік оновлено ${clock(new Date(fetched))}` }}</span>
        <button v-if="!editing" type="button" class="ghost" @click="editing = true">{{ tr`Змінити чергу` }}</button>
      </div>
      <button v-if="queue" type="button" class="ghost fold" :aria-expanded="!folded" :aria-label="folded ? tr`Розгорнути` : tr`Згорнути`" @click="scheduleFolded = !scheduleFolded">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path :d="folded ? 'M6 9l6 6 6-6' : 'M6 15l6-6 6 6'" />
        </svg>
      </button>
    </div>

    <p v-if="compact && !queue" class="say">{{ tr`Вкажіть свою чергу в` }} <a href="#site">{{ tr`Налаштуваннях` }}</a> {{ tr`— тут з’явиться світло по годинах і заряд станції.` }}</p>
    <QueueForm v-else-if="!compact && asking" @close="editing = false" />
    <p v-if="queue && problem" class="say">{{ problem }}</p>
    <template v-else-if="queue">
      <div v-if="folded || (compact && (!drawn.ownState || quiet))" class="state">
        <b>{{ quiet?.title ?? status.title }}</b>
        <span v-if="status.pill" class="pill" :class="{ ok: status.pill.ok, bad: status.pill.ok === false }">{{ status.pill.text }}</span>
      </div>
      <template v-if="!folded">
        <p v-if="!compact" class="lead">
          {{ f.lead }}
          <template v-if="f.verdict"><b :class="f.verdict.ok ? 'ok' : 'bad'">{{ f.verdict.head }}</b> {{ f.verdict.text }}</template>
        </p>
        <ReturnAsk v-if="asks && !compact" :off-plan="offPlan" :now="now">{{ due }}</ReturnAsk>
        <div v-if="full && f.days.length > 1" class="seg">
          <button v-for="(d, i) in f.days" :key="d.start" type="button" :aria-pressed="view === d" @click="dayIdx = i">{{ d.label }}</button>
        </div>
        <CalmDay :picture="calm" :calm="quiet" :other="day !== f.days[0]" :today="f.days[0]" :now="now" :room="compact">
          <component :is="drawn.picture" v-bind="picture" />
          <ScheduleLegend v-if="full && legend.length" :keys="legend" :limit="limit" :off-plan="offPlan" />
        </CalmDay>
        <ReturnAsk v-if="asks && compact" class="small" :off-plan="offPlan" :now="now">{{ due || tr`Поза графіком.` }}</ReturnAsk>
        <p v-if="full && factToday" class="fact">{{ factToday.text }}</p>
        <ul v-if="needs.length" class="needs">
          <li v-for="n in needs" :key="n.from" :class="{ short: !n.ok }">
            <small>{{ n.when }}</small>
            <b>{{ n.need > 100 ? tr`потрібно понад 100 %` : tr`потрібно ≥ ${n.need} %` }}</b>
            <span>≈ {{ n.will }} % {{ n.ok ? '✓' : '✗' }}{{ n.tip && ` · ${n.tip}` }}</span>
          </li>
        </ul>
        <template v-if="full">
          <ChargePlans :plans="plans" />
          <FactWeek :now="now" />
        </template>
        <p v-for="(w, i) in warns" :key="i" class="warn"><HalcyonIcon name="alert" :size="15" />{{ w }}</p>
        <p v-if="note" class="why">{{ note }}</p>
        <template v-if="full">
          <p v-if="noTomorrow && !emergency" class="foot">{{ tr`Графік на завтра ДТЕК ще не опублікував — він з’явиться тут, щойно вийде.` }}</p>
          <p class="foot">{{ footnote }}</p>
        </template>
      </template>
    </template>
  </section>
</template>

<style scoped>
.card { container-type: inline-size; display: flex; flex-direction: column; gap: 14px; }
.card.compact { gap: 10px; padding: 16px 18px; }
p { margin: 0; }
.head, .state { position: relative; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 8px; }
h2 { font-size: 18px; font-weight: 700; }
.compact h2 { font-size: 15px; font-weight: 620; }
/* The queue is changed in «Налаштування»: a finger has the height of a button to hit. */
.side { padding: 14px 0; margin: -14px 0; font-size: 12px; color: var(--muted); text-decoration: none; }
.side:hover { color: var(--text); }
.when { display: none; }
/* As tall folded as unfolded: folding moves nothing but what is below. */
.head:has(.fold) { min-height: 44px; padding-right: 56px; }
.fold { position: absolute; top: 0; right: 0; display: inline-flex; align-items: center; justify-content: center; width: 44px; min-height: 44px; padding: 0; }
.tools { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; }
.read { font-size: 13px; color: var(--muted); }
.state b { font-size: clamp(17px, 5.9cqi, 20px); font-weight: 660; letter-spacing: -0.01em; } /* smaller in a narrow card: in one row with the charge */
.pill { padding: 4px 10px; border-radius: 999px; background: var(--surface-3); color: var(--text-2); font-size: 13px; font-weight: 620; white-space: nowrap; }
.pill.ok { background: var(--ok-bg); color: var(--ok); }
.pill.bad { background: var(--warn-bg); color: var(--warn); }
.say { font-size: 14px; color: var(--text-2); }
.lead { font-size: 16px; line-height: 1.5; }
.lead b { font-weight: 620; }
.lead .ok { color: var(--ok); }
.lead .bad { color: var(--warn); }
.seg { align-self: flex-start; }
.fact { font-size: 15px; line-height: 1.5; color: var(--text-2); }
.warn { display: flex; gap: 6px; font-size: 13px; font-weight: 560; color: var(--warn); }
.warn svg { margin-top: 2px; }
.why { font-size: 12px; color: var(--muted); }
.normal .why, .full .why { font-size: 14px; color: var(--text-2); }
.foot { font-size: 13px; line-height: 1.5; color: var(--muted); }
/* «На кожне відключення»: a card an outage; the ones the charge will not last are outlined. */
.needs { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr)); gap: 8px; margin: 0; padding: 0; list-style: none; }
.needs li { display: flex; flex-direction: column; gap: 2px; padding: 10px 14px; border-radius: 14px; background: var(--surface-3); }
.needs li.short { box-shadow: inset 0 0 0 1px var(--warn-line); }
.needs small { font-size: 12px; color: var(--muted); }
.needs b { font-size: 14px; font-weight: 600; }
.needs span { font-size: 13px; font-weight: 620; color: var(--ok); }
.needs .short span { color: var(--warn); }

@container (max-width: 335px) { .pill { padding: 4px 8px; font-size: 12px; } }
@container (min-width: 560px) { .when { display: inline; } }
</style>
