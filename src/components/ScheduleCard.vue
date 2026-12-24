<script setup lang="ts">
// «Світло і заряд по годинах» (G2 of the design canvas): the DTEK schedule of the queue set in «Налаштування», a whole day
// hour by hour with the past shaded and a tab at now, and the charge: recorded until now, a forecast after. Only on «Огляд», for every
// station of the house (on a station's page it was too much, the user said). Without a queue nothing, or with askQueue a
// field for it: the user did not find it in «Налаштування». «Змінити чергу» opens the same field with the queue in it. The chevron
// folds it to now and the next two things that happen, one setting for every page. «Фактично»: today as the stations saw
// it, against the schedule.
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { actualDay, factWeek, loadFactDays } from '../devices/core/actual'
import { batteryOf, chargePlan, houseForecast, type Battery, type ChargePlan } from '../devices/core/hourly'
import { clock } from '../devices/core/runway'
import { when } from '../devices/core/scenarios'
import { lightAt, useSchedule, validQueue } from '../devices/core/schedule'
import type { Station } from '../devices/core/station'
import { scheduleFolded } from './scheduleFolded'

const props = defineProps<{ stations: Station[]; askQueue?: boolean }>()
const { queue, days, fetched, state } = useSchedule()

const editing = ref(false)
const typed = ref('')
const typedWrong = ref(false)
function edit() {
  typed.value = queue.value
  typedWrong.value = false
  editing.value = true
}
// The queue field is open; its warning goes with it (a cancelled or folded edit leaves none behind).
const asking = computed(() => !queue.value || (editing.value && !scheduleFolded.value))
function setQueue() {
  const q = validQueue(typed.value)
  typedWrong.value = !q
  if (!q) return
  queue.value = q
  editing.value = false
}

const now = ref(Date.now())
let tick = 0
onMounted(() => (tick = window.setInterval(() => (now.value = Date.now()), 60_000)))
onUnmounted(() => clearInterval(tick))

const batteries = computed(() => props.stations.map((st) => batteryOf(st, now.value, days.value)).filter((b): b is Battery => b !== null))
const many = computed(() => props.stations.length > 1)
// The marker at now: with every station switched off its charge is the one last seen, so it says when — another day in full.
const nowLabel = computed(() => {
  const seen = f.value.seenAt
  if (seen === null) return `зараз ${clock(new Date(now.value))}`
  return `востаннє ${new Date(seen).toDateString() === new Date(now.value).toDateString() ? clock(new Date(seen)) : when(seen, now.value)}`
})
// The house's charge at a past minute, from the stations' recorded minutes; null when none of them was recorded then.
// A station read once a minute, not held (a background tab's timers wake once a minute), lands a minute or two off.
const NEAR = [0, -1, 1, -2, 2].map((k) => k * 60_000)
const recorded = computed(() => {
  const maps = props.stations.map((st) => ({ cap: st.driver.capacityWh, soc: new Map(st.history.value.map((p) => [p.t, p.soc])) }))
  return (t: number) => {
    let wh = 0
    let cap = 0
    for (const m of maps) {
      const s = NEAR.map((d) => m.soc.get(t + d)).find((v) => v !== undefined)
      if (s !== undefined) (wh += s * m.cap), (cap += m.cap)
    }
    return cap ? Math.round(wh / cap) : null
  }
})
const f = computed(() => {
  const live = props.stations.filter((st) => st.status.value && st.live.value)
  const lightNow = live.length ? live.some((st) => st.status.value!.gridHz > 0) : null
  return houseForecast(days.value, now.value, lightNow, batteries.value, recorded.value)
})
// While there is power and an outage ahead: what each grid charge power gives by it, station by station.
const plans = computed(() => {
  const by = f.value.chargeBy
  return by === null ? [] : props.stations.map((st) => chargePlan(st, now.value, by, many.value)).filter((p): p is ChargePlan => p !== null)
})
const dayIdx = ref(0)
// At midnight «Завтра» becomes today: back to the first tab, or the page would show the day after.
watch(() => f.value.days[0]?.start, () => (dayIdx.value = 0))
const view = computed(() => f.value.days[dayIdx.value] ?? f.value.days[0])
const fact = computed(() => {
  const today = f.value.days[0]
  return today ? actualDay(props.stations.map((st) => st.history.value), today.start, now.value, (t) => lightAt(days.value, t)) : null
})
const factToday = computed(() => (view.value === f.value.days[0] ? fact.value : null))
// The week against the schedule, kept a day at a time; shown once a day before today is kept.
const week = computed(() => factWeek(loadFactDays(), now.value))
const weekShown = computed(() => week.value.rows.some((r) => r.day !== 'сьогодні'))
const keys = computed(() => KEYS.filter((k) => factToday.value?.segments.some((g) => g.kind === k.kind)))
// The outage going on now: since when the stations saw it, over the schedule's guess.
const chain = computed(() => {
  const c = f.value.chain
  const since = fact.value?.since
  return since != null && c[0]?.icon === 'off' ? [{ ...c[0], when: `зараз · з ${clock(new Date(since))}` }, ...c.slice(1)] : c
})
// The day's end by the calendar: 23 or 25 hours on the days the clocks change.
const dayEnd = computed(() => (view.value ? new Date(view.value.start).setDate(new Date(view.value.start).getDate() + 1) : 0))
// Where a moment falls by the clock, not by the time gone by: the columns are the 24 hours of the clock, also on
// the days it is moved (by elapsed time an outage at 08:00 would sit under 07:00 the day the clocks go forward).
const pos = (t: number) => {
  if (t <= view.value.start) return 0
  if (t >= dayEnd.value) return 100
  const d = new Date(t)
  return ((d.getHours() * 60 + d.getMinutes()) / 1440) * 100
}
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

// With no hours to show: loading, failed, emergency outages, or no such queue.
const problem = computed(() => {
  if (state.value === 'no-queue') return `У графіку ДнЕМ немає черги ${queue.value}.`
  if (f.value.days.length) return ''
  if (state.value === 'error') return 'Не вдалося завантажити графік. Спробую знову за 15 хв.'
  if (state.value === 'emergency') return 'Діють екстрені відключення — графіка зараз немає, світло можуть вимкнути будь-коли.'
  return fetched.value ? 'Графіка на сьогодні ще немає.' : 'Завантажую графік…'
})

// No station connected here ever (a new visitor who typed the queue): there is none to be off line.
const noStation = computed(() => !props.stations.some((st) => st.deviceName.value))
const why = computed(() =>
  noStation.value
    ? 'Підключіть станцію — і тут буде її заряд по годинах.'
    : f.value.charge === 'offline'
    ? `${many.value ? 'Жодна станція не на зв’язку' : 'Станція не на зв’язку'} з сайтом — тому заряд далі не рахую. Підключіть її, і він з’явиться тут.`
    : 'Ще не знаю, скільки станція бере сама, — заряд далі порахую після першого відключення, яке побачить сайт.',
)
const footnote = computed(() => {
  const past = 'Заряд до зараз — як його записав сайт («—»: даних від станції тоді не було)'
  if (f.value.charge !== 'ok') return `${past}.`
  // On line: the appliances and the station as now. Switched off: its last seen charge, kept.
  const live = batteries.value.filter((b) => b.seenAt === undefined)
  const load = live.reduce((a, b) => a + b.loadW, 0)
  const own = live.reduce((a, b) => a + b.ownW!, 0)
  const m = batteries.value.length > 1
  const from = [
    ...(live.length ? [`якщо прилади братимуть стільки ж, як зараз (~${load} W), а ${live.length > 1 ? 'станції самі' : 'станція сама'} ~${own} W`] : []),
    ...batteries.value
      .filter((b) => b.seenAt !== undefined)
      .map((b) => `${m ? `${b.name} — ` : ''}${Math.round(b.soc)} %, як сайт бачив ${m ? 'її' : 'станцію'} ${when(b.seenAt!, now.value)}: вимкнена станція не розряджається`),
  ]
  // Charged by the grid only in the socket: said, since a station out of it stays where it is when the power is back.
  const out = batteries.value.filter((b) => b.plugged !== true)
  const plug = !out.length
    ? `Коли світло є, ${m ? 'станції заряджаються' : 'станція заряджається'} від мережі.`
    : m
      ? `Зарядку від мережі не рахую для: ${out.map((b) => b.name).join(', ')} — коли світло було, ${out.length > 1 ? 'вони були' : 'вона була'} не в розетці.`
      : `Зарядку від мережі не рахую: ${out[0].plugged === false ? 'коли світло було, станція була не в розетці' : 'сайт ще не бачив станцію в розетці'}.`
  return `${past}, далі — прогноз: ${from.join('; ')}. ${plug} Сайт перераховує його щохвилини.`
})
// The aggregator gets tomorrow only once DTEK publishes it, and the card says why there is no «Завтра».
const noTomorrow = computed(() => lightAt(days.value, new Date(now.value).setHours(24, 0, 0, 0)) === null)
const pad = (h: number) => String(h).padStart(2, '0')
const BULB = 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.2h5c0-.9.4-1.7 1.1-2.2A6 6 0 0 0 12 3z'
const TONE = { on: 'var(--ok)', off: 'var(--warn)', empty: 'var(--warn)', later: 'var(--muted)' }
const KEYS = [
  { kind: 'off', text: 'станції бачили: світла немає' },
  { kind: 'on', text: 'світло було' },
  { kind: 'unseen', text: 'немає даних від станції' },
]
</script>

<template>
  <section v-if="queue || askQueue" class="card stack" aria-labelledby="sch-h">
    <div class="head">
      <h2 id="sch-h">{{ queue ? `Світло і заряд по годинах · черга ${queue}` : 'Графік відключень ДТЕК' }}</h2>
      <div v-if="queue && !scheduleFolded" class="tools">
        <span v-if="fetched" class="when">графік оновлено {{ clock(new Date(fetched)) }}</span>
        <button v-if="!editing" type="button" class="ghost" @click="edit">Змінити чергу</button>
      </div>
      <button v-if="queue" type="button" class="ghost fold" :aria-expanded="!scheduleFolded" :aria-label="scheduleFolded ? 'Розгорнути' : 'Згорнути'" @click="scheduleFolded = !scheduleFolded">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path :d="scheduleFolded ? 'M6 9l6 6 6-6' : 'M6 15l6-6 6 6'" />
        </svg>
      </button>
    </div>
    <p v-if="!queue" class="ask">Вкажіть свою чергу — тут з’явиться світло по годинах на сьогодні й завтра, а сайт сам підставлятиме, коли повернеться світло і чи вистачить заряду станції.</p>
    <form v-if="asking" class="row" @submit.prevent="setQueue">
      <label for="queue-here" class="muted">Черга</label>
      <input id="queue-here" v-model="typed" type="text" inputmode="decimal" maxlength="5" placeholder="напр. 14.1" :aria-invalid="typedWrong" />
      <button type="submit">{{ queue ? 'Зберегти' : 'Показати графік' }}</button>
      <button v-if="queue" type="button" class="ghost" @click="editing = false">Скасувати</button>
      <a href="https://www.dtek-dnem.com.ua/ua/shutdowns" target="_blank" rel="noopener">Як дізнатися свою чергу</a>
    </form>
    <p v-if="asking && typedWrong" class="foot warn">Черга записується так: 14.1 — номер, крапка, підчерга.</p>
    <p v-if="!queue" class="foot">Дніпро, ДнЕМ. Графік береться з відкритого джерела, ваша черга лишається в цьому браузері.</p>
    <p v-else-if="problem" class="problem">{{ problem }}</p>
    <template v-else>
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
      <!-- One outage is the verdict's already: the list from two. -->
      <table v-if="!scheduleFolded && f.needs.length > 1" class="needs">
        <caption>На кожне відключення</caption>
        <thead>
          <tr><th scope="col">Відключення</th><th scope="col">Потрібно</th><th scope="col">Буде</th></tr>
        </thead>
        <tbody>
          <tr v-for="n in f.needs" :key="n.when">
            <th scope="row">{{ n.when }}<span v-if="n.tip">{{ n.tip }}</span></th>
            <td>{{ n.need > 100 ? 'понад 100 %' : `≥ ${n.need} %` }}</td>
            <td :class="n.ok ? 'ok' : 'warn'">≈ {{ n.will }} % {{ n.ok ? '✓' : '✗' }}</td>
          </tr>
        </tbody>
      </table>
      <div v-for="p in plans" :key="p.who" class="plan">
        <p v-if="p.charging">{{ p.charging }}</p>
        <template v-else>
          <p>Якщо поставити {{ p.who }} на зарядку зараз, до відключення <b>{{ p.by }}</b> вона набере:</p>
          <ul>
            <li v-for="s in p.steps" :key="s.w" :class="{ set: s.set, full: s.full }"><small>{{ s.w }}</small><b>{{ s.soc }}</b></li>
          </ul>
          <p class="note">{{ p.note }}</p>
        </template>
      </div>
      <p v-if="scheduleFolded && fact" class="foot">{{ fact.short }}</p>
    </template>
    <template v-if="queue && !problem && !scheduleFolded">
      <div v-if="f.days.length > 1" class="seg">
        <button v-for="(d, i) in f.days" :key="d.start" type="button" :aria-pressed="view === d" @click="dayIdx = i">{{ d.label }}</button>
      </div>
      <div ref="scroller" class="scroll">
        <div class="tl">
          <div class="area" aria-hidden="true">
            <template v-for="o in view.outages" :key="o.from">
              <div class="tint" :style="{ left: at(o.from), width: span(o.from, o.to) }" />
              <div class="otitle" :class="{ first: o.from <= view.start, last: o.to >= dayEnd }" :style="{ left: at(o.from), width: span(o.from, o.to) }">{{ o.title }}</div>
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
            <div class="rl">Світло</div>
            <div v-for="(h, i) in view.hours" :key="`l${h.t}`" class="icon">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" :stroke="h.light ? 'var(--ok)' : 'var(--warn)'" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" role="img" :aria-label="`${pad(i)}:00 — ${h.light ? 'світло є' : 'без світла'}`">
                <path :d="BULB" />
                <path v-if="!h.light" d="M4 4l16 16" />
              </svg>
            </div>
            <template v-if="factToday">
              <div class="rl">Фактично</div>
              <div class="fact" aria-hidden="true">
                <div v-for="g in factToday.segments" :key="g.from" :class="`k-${g.kind}`" :style="{ left: at(g.from), width: span(g.from, g.to) }" />
              </div>
            </template>
            <div class="rl">Заряд, %</div>
            <div v-for="h in view.hours" :key="`c${h.t}`" class="soc" :class="{ warn: h.empty }">
              {{ h.soc === null ? '—' : h.t > now ? `≈${h.soc}` : h.soc }}
            </div>
            <div class="rl" /><div class="tab" />
          </div>
        </div>
      </div>
      <div v-if="factToday" class="factsum">
        <p>{{ factToday.text }}</p>
        <div class="keys">
          <span v-for="k in keys" :key="k.kind"><i :class="`k-${k.kind}`" />{{ k.text }}</span>
        </div>
      </div>
      <div v-if="weekShown" class="week">
        <p>{{ week.line }}</p>
        <table>
          <thead>
            <tr><th scope="col">День</th><th scope="col">За графіком</th><th scope="col">Фактично</th><th scope="col">Різниця</th></tr>
          </thead>
          <tbody>
            <tr v-for="r in week.rows" :key="r.key">
              <th scope="row">{{ r.day }}<span v-if="r.outside" class="outside">{{ r.outside }}</span><span v-if="r.unknown">{{ r.unknown }}</span></th>
              <td>{{ r.plan }}</td>
              <td>{{ r.fact }}</td>
              <td>{{ r.diff }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-if="f.charge !== 'ok'" class="why">{{ why }}</p>
      <!-- With today's hours shown, the emergency outages the file declares are tomorrow's. -->
      <p v-if="noTomorrow && state === 'emergency'" class="foot warn">На завтра оголошено екстрені відключення — графіка немає, світло можуть вимкнути будь-коли.</p>
      <p v-else-if="noTomorrow" class="foot">Графік на завтра ДТЕК ще не опублікував — він з’явиться тут, щойно вийде.</p>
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
.scroll { overflow-x: auto; --rl: 90px; } /* the row names' width */
/* A 320 phone: narrower row names leave the outage title room to show whole. */
@media (max-width: 359px) {
  .scroll { --rl: 64px; }
  .rl { font-size: 13px; }
}
.tl { position: relative; min-width: 1050px; }
/* Outages and now, by the clock over the 24 hour columns (the row names left out). */
.area { position: absolute; top: 0; bottom: 0; left: var(--rl); right: 0; pointer-events: none; }
.tint { position: absolute; top: 0; bottom: 0; border-radius: 12px; background: var(--warn-soft); }
/* Wider than a short outage at the day's ends, a title stays inside the day: from its start, or up to its end. */
.otitle { position: absolute; top: 8px; display: flex; justify-content: center; font-size: 13px; font-weight: 600; color: var(--warn); white-space: nowrap; }
/* Centred between two spacers while it fits; wider, the spacers go to nothing and it rests on the day's edge. */
.otitle.first::before, .otitle.first::after, .otitle.last::before, .otitle.last::after { content: ''; flex: 1 1 0; }
.otitle.first { justify-content: flex-start; }
.otitle.last { flex-direction: row-reverse; justify-content: flex-start; }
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
.icon { display: flex; justify-content: center; padding: 12px 0; }
.soc { padding: 12px 0; text-align: center; font-size: 13px; font-weight: 600; }
/* «Фактично»: over the shade, so the day gone shows what the stations saw against the schedule above it. */
.fact { grid-column: span 24; position: relative; z-index: 2; height: 30px; }
.fact div { position: absolute; top: 11px; height: 8px; }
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
.plan { display: flex; flex-direction: column; gap: 10px; padding: 14px 16px; border-radius: 14px; border: 1px solid var(--line); }
.plan p { margin: 0; font-size: 15px; color: var(--text-2); }
.plan p b { color: var(--text); }
.plan ul { display: flex; flex-wrap: wrap; gap: 8px; margin: 0; padding: 0; list-style: none; }
.plan li { display: flex; flex-direction: column; gap: 2px; min-width: 104px; padding: 8px 14px; border-radius: 12px; background: var(--raised); }
.plan li small { font-size: 12px; color: var(--muted); }
.plan li b { font-family: var(--display); font-size: 18px; font-weight: 700; }
.plan li.full b { color: var(--ok); }
.plan li.set { box-shadow: inset 0 0 0 1px var(--glow-info, #3B4A66); }
.plan .note { font-size: 13px; color: var(--muted); }
.why { margin: 0; padding: 12px 16px; border-radius: 12px; background: var(--raised); font-size: 14px; color: var(--text-2); }
.foot { margin: 0; font-size: 13px; line-height: 1.5; color: var(--muted); }
.week p { margin: 0 0 8px; font-size: 15px; line-height: 1.5; color: var(--text-2); }
.week table { width: 100%; max-width: 640px; border-collapse: collapse; font-size: 14px; }
.week th, .week td { padding: 8px; text-align: right; border-top: 1px solid var(--line); white-space: nowrap; }
.week thead th { border-top: 0; padding-top: 0; font-size: 12px; font-weight: 600; color: var(--muted); }
.week th:first-child { text-align: left; padding-left: 0; }
.week td:last-child, .week th:last-child { padding-right: 0; }
.week tbody th { font-weight: 600; }
.week tbody th span { display: block; font-size: 12px; font-weight: 400; color: var(--muted); }
.week tbody th span.outside { color: var(--warn); }
@media (max-width: 600px) { .week th, .week td { padding: 8px 4px; font-size: 13px; white-space: normal; } }
.foot.warn { color: var(--warn); }
.ask { margin: 0; max-width: 760px; font-size: 15px; color: var(--text-2); }
.row { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
.row input { width: 140px; min-height: 44px; padding: 0 14px; border-radius: 10px; border: 1px solid var(--line-2); background: var(--bg); color: var(--text); font: 600 17px var(--display); }
.row a { display: inline-flex; align-items: center; min-height: 44px; font-size: 14px; font-weight: 600; text-decoration: none; }
</style>
