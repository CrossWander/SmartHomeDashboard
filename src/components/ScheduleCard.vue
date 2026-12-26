<script setup lang="ts">
// «Світло і заряд по годинах» (G2 of the design canvas): the DTEK schedule of the queue set in «Налаштування», a whole day
// hour by hour with the past shaded and a tab at now, and the charge: recorded until now, a forecast after. Only on «Огляд», for every
// station of the house (on a station's page it was too much, the user said). Without a queue nothing, or with askQueue a
// field for it: the user did not find it in «Налаштування». «Змінити чергу» opens the same field with the queue in it. The chevron
// folds it to now and the next two things that happen, one setting for every page. «Фактично»: today as the stations saw
// it, against the schedule.
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { clock } from '../devices/core/runway'
import type { Station } from '../devices/core/station'
import CalmDay from './schedule/calm/CalmDay.vue'
import ChargePlans from './schedule/ChargePlans.vue'
import FactWeek from './schedule/FactWeek.vue'
import QueueForm from './schedule/QueueForm.vue'
import ReturnAsk from './schedule/ReturnAsk.vue'
import { useScheduleDay } from './schedule/useScheduleDay'
import { dayEndOf, dayPos } from './scheduleCompact'
import { scheduleFolded } from './scheduleFolded'
import { tr } from '../i18n/tr'

/** calm: the picture in place of the hours on a day with no outages left; none — always the hours. */
const props = withDefaults(defineProps<{ stations: Station[]; askQueue?: boolean; calm?: string }>(), { calm: 'none' })
const { queue, fetched, state, now, f, seen, plans, offPlan, asks, dayIdx, view, fact, factToday, problem, why, footnote, noTomorrow, quiet } = useScheduleDay(() => props.stations)

const editing = ref(false)
// The queue field is open; what is typed goes with it (a cancelled or folded edit leaves nothing behind).
const asking = computed(() => !queue.value || (editing.value && !scheduleFolded.value))
// The marker at now: with every station switched off its charge is the one last seen, so it says when.
const nowLabel = computed(() => seen.value ?? tr`зараз ${clock(new Date(now.value))}`)
const keys = computed(() => KEYS.filter((k) => factToday.value?.segments.some((g) => g.kind === k.kind)))
// The outage going on now: since when the stations saw it, over the schedule's guess.
const chain = computed(() => {
  const c = f.value.chain
  const since = fact.value?.since
  return since != null && c[0]?.icon === 'off' ? [{ ...c[0], when: tr`зараз · з ${clock(new Date(since))}` }, ...c.slice(1)] : c
})
const dayEnd = computed(() => (view.value ? dayEndOf(view.value.start) : 0))
const pos = (t: number) => dayPos(t, view.value.start)
const at = (t: number) => `${pos(t)}%`
const span = (from: number, to: number) => `${pos(to) - pos(from)}%`
const nowAt = computed(() => (view.value && now.value >= view.value.start && now.value < dayEnd.value ? at(now.value) : null))

// On a phone the day scrolls sideways: it opens at now, a third of the way in. On a narrow phone a third is under the
// row names (--rl: 90 px, 64 below 360), with now's tab and the outage title over it: there now goes to the middle of
// the hours beside them (at most 200 px in, so from about 600 px wide it is the third again).
const scroller = ref<HTMLElement | null>(null)
async function toNow() {
  await nextTick()
  const el = scroller.value
  if (!el || !nowAt.value) return
  const rl = parseFloat(getComputedStyle(el).getPropertyValue('--rl')) || 90
  const x = Math.max(el.clientWidth / 3, Math.min(200, rl + (el.clientWidth - rl) / 2))
  el.scrollLeft = rl + (parseFloat(nowAt.value) / 100) * (el.scrollWidth - rl) - x
}
onMounted(toNow)
// Each source on its own: a getter making a new array would fire at every reading and pull the day back under the finger.
watch([dayIdx, () => f.value.days.length, scheduleFolded], toNow)

const pad = (h: number) => String(h).padStart(2, '0')
const BULB = 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.2h5c0-.9.4-1.7 1.1-2.2A6 6 0 0 0 12 3z'
const TONE = { on: 'var(--ok)', off: 'var(--warn)', empty: 'var(--warn)', later: 'var(--muted)' }
const KEYS = [
  { kind: 'off', text: tr`станції бачили: світла немає` },
  { kind: 'on', text: tr`світло було` },
  { kind: 'unseen', text: tr`немає даних від станції` },
]
</script>

<template>
  <section v-if="queue || askQueue" class="card stack" aria-labelledby="sch-h">
    <div class="head">
      <h2 id="sch-h">{{ queue ? tr`Світло і заряд по годинах · черга ${queue}` : tr`Графік відключень ДТЕК` }}</h2>
      <div v-if="queue && !scheduleFolded" class="tools">
        <span v-if="fetched" class="when">{{ tr`графік оновлено ${clock(new Date(fetched))}` }}</span>
        <button v-if="!editing" type="button" class="ghost" @click="editing = true">{{ tr`Змінити чергу` }}</button>
      </div>
      <button v-if="queue" type="button" class="ghost fold" :aria-expanded="!scheduleFolded" :aria-label="scheduleFolded ? tr`Розгорнути` : tr`Згорнути`" @click="scheduleFolded = !scheduleFolded">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path :d="scheduleFolded ? 'M6 9l6 6 6-6' : 'M6 15l6-6 6 6'" />
        </svg>
      </button>
    </div>
    <QueueForm v-if="asking" @close="editing = false" />
    <p v-if="queue && problem" class="problem">{{ problem }}</p>
    <template v-else-if="queue">
      <ol v-if="scheduleFolded" class="chain">
        <li v-for="(s, i) in chain" :key="i" :class="{ alert: s.warn }">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" :stroke="TONE[s.icon]" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <template v-if="s.icon === 'on' || s.icon === 'off'"><path :d="BULB" /><path v-if="s.icon === 'off'" d="M4 4l16 16" /></template>
            <template v-else-if="s.icon === 'empty'"><rect x="2" y="7" width="17" height="10" rx="2" /><path d="M22 11v2M5 10v4" /></template>
            <template v-else><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></template>
          </svg>
          <div><small>{{ s.when }}</small><b>{{ s.text }}</b></div>
        </li>
      </ol>
      <p v-else class="lead">
        {{ f.lead }}
        <template v-if="f.verdict"><b :class="f.verdict.ok ? 'ok' : 'warn'">{{ f.verdict.head }}</b> {{ f.verdict.text }}</template>
      </p>
      <ReturnAsk v-if="asks && !scheduleFolded" :off-plan="offPlan" :now="now" />
      <!-- One outage is the verdict's already: the list from two. -->
      <table v-if="!scheduleFolded && f.needs.length > 1" class="needs">
        <caption>{{ tr`На кожне відключення` }}</caption>
        <thead>
          <tr><th scope="col">{{ tr`Відключення` }}</th><th scope="col">{{ tr`Потрібно` }}</th><th scope="col">{{ tr`Буде` }}</th></tr>
        </thead>
        <tbody>
          <tr v-for="n in f.needs" :key="n.from">
            <th scope="row">{{ n.when }}<span v-if="n.tip">{{ n.tip }}</span></th>
            <td>{{ n.need > 100 ? tr`понад 100 %` : `≥ ${n.need} %` }}</td>
            <td :class="n.ok ? 'ok' : 'warn'">≈ {{ n.will }} % {{ n.ok ? '✓' : '✗' }}</td>
          </tr>
        </tbody>
      </table>
      <ChargePlans :plans="plans" />
      <p v-if="scheduleFolded && fact" class="foot">{{ fact.short }}</p>
    </template>
    <template v-if="queue && !problem && !scheduleFolded">
      <div v-if="f.days.length > 1" class="seg">
        <button v-for="(d, i) in f.days" :key="d.start" type="button" :aria-pressed="view === d" @click="dayIdx = i">{{ d.label }}</button>
      </div>
      <CalmDay :picture="calm" :calm="quiet" :other="view !== f.days[0]" :today="f.days[0]" :now="now">
        <div ref="scroller" class="scroll" :style="{ '--rows': factToday ? 3 : 2 }" data-grows>
          <div class="tl">
            <div class="area" aria-hidden="true">
              <template v-for="o in view.outages" :key="o.from">
                <div class="tint" :style="{ left: at(o.from), width: span(o.from, o.to) }" />
                <div class="otitle" :class="{ first: o.from <= view.start, last: o.to >= dayEnd }" :style="{ left: at(o.from), width: span(o.from, o.to) }">{{ o.title }}</div>
              </template>
              <template v-if="view.unknown">
                <div class="tint unknown" :style="{ left: 0, width: at(view.unknown.to) }" />
                <!-- Shorter, it would run into the title of the outage after it; the «?» say it. -->
                <div v-if="view.unknown.to - view.unknown.from >= 7_200_000" class="otitle first unknown" :style="{ left: 0, width: at(view.unknown.to) }">{{ tr`Невідомо` }}</div>
              </template>
              <div v-if="nowAt" class="shade" :style="{ width: nowAt }" />
              <div v-if="nowAt" class="now" :class="{ start: parseFloat(nowAt) < 7, end: parseFloat(nowAt) > 93 }" :style="{ left: nowAt }">
                <span>{{ nowLabel }}<template v-if="f.socNow !== null"> · {{ f.socNow }} %</template></span>
              </div>
            </div>
            <div class="cells">
              <div class="rl" /><div class="titles" />
              <div class="rl" />
              <div v-for="(h, i) in view.hours" :key="`h${h.t}`" class="hour">{{ pad(i) }}</div>
              <div class="rl">{{ tr`Світло` }}</div>
              <div v-for="(h, i) in view.hours" :key="`l${h.t}`" class="icon">
                <span v-if="h.light === null" role="img" :aria-label="tr`${pad(i)}:00 — невідомо`">?</span>
                <svg v-else width="20" height="20" viewBox="0 0 24 24" fill="none" :stroke="h.light ? 'var(--ok)' : 'var(--warn)'" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" role="img" :aria-label="`${pad(i)}:00 — ${h.light ? tr`світло є` : tr`без світла`}`">
                  <path :d="BULB" />
                  <path v-if="!h.light" d="M4 4l16 16" />
                </svg>
              </div>
              <template v-if="factToday">
                <div class="rl">{{ tr`Фактично` }}</div>
                <div class="fact" aria-hidden="true">
                  <div v-for="g in factToday.segments" :key="g.from" :class="`k-${g.kind}`" :style="{ left: at(g.from), width: span(g.from, g.to) }" />
                </div>
              </template>
              <div class="rl">{{ tr`Заряд, %` }}</div>
              <div v-for="h in view.hours" :key="`c${h.t}`" class="soc" :class="{ warn: h.empty }">
                {{ h.soc === null ? '—' : h.t > now ? `≈${h.soc}` : h.soc }}
              </div>
              <div class="rl" /><div class="tab" />
            </div>
          </div>
        </div>
      </CalmDay>
      <div v-if="factToday" class="factsum">
        <p>{{ factToday.text }}</p>
        <div class="keys">
          <span v-for="k in keys" :key="k.kind"><i :class="`k-${k.kind}`" />{{ k.text }}</span>
        </div>
      </div>
      <FactWeek :now="now" />
      <p v-if="why" class="why">{{ why }}</p>
      <!-- With today's hours shown, the emergency outages the file declares are tomorrow's. -->
      <p v-if="noTomorrow && state === 'emergency'" class="foot warn">{{ tr`На завтра оголошено екстрені відключення — графіка немає, світло можуть вимкнути будь-коли.` }}</p>
      <p v-else-if="noTomorrow" class="foot">{{ tr`Графік на завтра ДТЕК ще не опублікував — він з’явиться тут, щойно вийде.` }}</p>
      <p class="foot">{{ footnote }}</p>
    </template>
  </section>
</template>

<style scoped>
/* As tall folded as unfolded (the button sets it): folding moves nothing but what is below. */
.head { position: relative; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 4px 12px; min-height: 44px; }
.head:has(.fold) { padding-right: 56px; }
.fold { position: absolute; top: 0; right: 0; display: inline-flex; align-items: center; justify-content: center; width: 44px; min-height: 44px; padding: 0; }
.head h2 { font-size: 18px; font-weight: 700; }
.when { font-size: 13px; color: var(--muted); }
.tools { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; }
.problem { margin: 0; font-size: 15px; color: var(--text-2); }
.lead { margin: 0; font-size: 17px; line-height: 1.5; }
.lead b { font-weight: 600; }
.ok { color: var(--ok); }
.warn { color: var(--warn); }
.seg { align-self: flex-start; }
/* A day does not fit a phone: it scrolls sideways, opening at now. */
/* --rl: the row names' width; --share: of a taller block, to each row. */
.scroll { overflow-x: auto; --rl: 90px; --share: calc(var(--grow, 0px) / var(--rows)); }
/* A 320 phone: narrower row names leave the outage title room to show whole. */
@media (max-width: 359px) {
  .scroll { --rl: 64px; }
  .rl { font-size: 13px; }
}
.tl { position: relative; min-width: 1050px; }
/* Outages and now, by the clock over the 24 hour columns (the row names left out). */
.area { position: absolute; top: 0; bottom: 0; left: var(--rl); right: 0; pointer-events: none; }
.tint { position: absolute; top: 0; bottom: 0; border-radius: 12px; background: var(--warn-soft); }
.tint.unknown { background: color-mix(in srgb, var(--muted) 12%, transparent); }
/* Wider than a short outage at the day's ends, a title stays inside the day: from its start, or up to its end. */
.otitle { position: absolute; top: 8px; display: flex; justify-content: center; font-size: 13px; font-weight: 600; color: var(--warn); white-space: nowrap; }
/* Centred between two spacers while it fits; wider, the spacers go to nothing and it rests on the day's edge. */
.otitle.first::before, .otitle.first::after, .otitle.last::before, .otitle.last::after { content: ''; flex: 1 1 0; }
.otitle.first { justify-content: flex-start; }
.otitle.last { flex-direction: row-reverse; justify-content: flex-start; }
.otitle.unknown { color: var(--text-2); }
/* The day gone under a shade that fades out at now; under the hours a tab says now, kept inside the day at its ends. */
.shade { position: absolute; top: 0; bottom: 0; left: 0; z-index: 1; border-radius: 12px 0 0 12px; background: linear-gradient(to right, var(--shade) calc(100% - 28px), transparent); }
.now { position: absolute; bottom: 4px; z-index: 1; width: 0; }
.now::before { content: ''; position: absolute; bottom: 100%; left: -6px; border: 6px solid transparent; border-top: 0; border-bottom-color: var(--text); }
.now span { display: block; width: max-content; transform: translateX(-50%); padding: 3px 10px; border-radius: 9px; background: var(--text); color: var(--bg); font-size: 12px; font-weight: 700; white-space: nowrap; }
.now.start span { transform: translateX(-12px); }
.now.end span { transform: translateX(calc(-100% + 12px)); }
/* Not the global .grid: its gap would open slits between the rows and shift the hours off the clock. */
.cells { position: relative; display: grid; grid-template-columns: var(--rl) repeat(24, minmax(0, 1fr)); align-items: center; }
.titles { grid-column: span 24; height: 30px; }
.tab { grid-column: span 24; height: 30px; }
/* The row names stay put while the hours scroll under them on a phone, over the shade and the outages. */
.rl { position: sticky; left: 0; z-index: 3; align-self: stretch; display: flex; align-items: center; background: var(--surface-solid); font-size: 14px; color: var(--text-2); }
.hour { padding: 6px 0 12px; text-align: center; font-size: 13px; color: var(--muted); }
.icon { display: flex; justify-content: center; padding: calc(12px + var(--share) / 2) 0; }
.icon span { font-weight: 700; line-height: 20px; color: var(--muted); }
.soc { padding: calc(12px + var(--share) / 2) 0; text-align: center; font-size: 13px; font-weight: 600; }
/* «Фактично»: over the shade, so the day gone shows what the stations saw against the schedule above it. */
.fact { grid-column: span 24; position: relative; z-index: 2; height: calc(30px + var(--share)); }
.fact div { position: absolute; top: 11px; bottom: 11px; }
.fact div:first-child { border-radius: 4px 0 0 4px; }
.fact div:last-child { border-radius: 0 4px 4px 0; }
.k-off { background: var(--fact-off, #E8743B); }
.k-on { background: var(--ok-dim); }
.k-unseen { background: repeating-linear-gradient(135deg, #6B717C 0 3px, var(--surface) 3px 7px); }
.factsum { display: flex; flex-direction: column; gap: 6px; }
.factsum p { margin: 0; font-size: 15px; line-height: 1.5; color: var(--text-2); }
.keys { display: flex; flex-wrap: wrap; gap: 6px 16px; font-size: 13px; color: var(--muted); }
.keys span { display: inline-flex; align-items: center; gap: 6px; }
.keys i { width: 18px; height: 8px; border-radius: 4px; }
/* Folded: now and what comes next, one after another; on a phone one under another. */
.chain { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 34px; margin: 0; padding: 0; list-style: none; }
.chain li { position: relative; display: flex; align-items: center; gap: 10px; padding: 10px 14px; border-radius: 14px; background: var(--raised); }
.chain li + li::before { content: '→'; position: absolute; left: -24px; font-size: 18px; color: var(--muted); }
.chain li.alert { box-shadow: inset 0 0 0 1px var(--glow-warn, #6B5223); }
.chain li.alert b { color: var(--warn); }
.chain small { display: block; font-size: 12px; color: var(--muted); }
.chain b { font-size: 15px; font-weight: 700; }
@media (max-width: 600px) {
  .chain { flex-direction: column; align-items: stretch; gap: 8px; }
  .chain li + li::before { display: none; }
}
/* «Якщо поставити на зарядку зараз»: a chip a power, the one set in the station outlined, the one that fills it green. */
.needs { width: 100%; max-width: 640px; border-collapse: collapse; font-size: 14px; }
.needs caption { text-align: left; padding-bottom: 6px; font-size: 15px; font-weight: 600; }
.needs th, .needs td { padding: 8px; text-align: right; border-top: 1px solid var(--line); white-space: nowrap; }
.needs thead th { border-top: 0; padding-top: 0; font-size: 12px; font-weight: 600; color: var(--muted); }
.needs th:first-child { text-align: left; padding-left: 0; }
.needs td:last-child, .needs th:last-child { padding-right: 0; }
.needs tbody th { font-weight: 600; }
.needs tbody th span { display: block; font-size: 12px; font-weight: 400; color: var(--warn); white-space: normal; }
/* A narrow phone: the outages wrap (balanced: «завтра» over «00:00–02:00», not «00:00–» over «02:00»), the figures stay
   whole, and the table fits the card. */
@media (max-width: 419px) {
  .needs th, .needs td { padding: 8px 4px; font-size: 13px; }
  .needs tbody th { white-space: normal; text-wrap: balance; }
}
.why { margin: 0; padding: 12px 16px; border-radius: 12px; background: var(--raised); font-size: 14px; color: var(--text-2); }
.foot { margin: 0; font-size: 13px; line-height: 1.5; color: var(--muted); }
.foot.warn { color: var(--warn); }
</style>
