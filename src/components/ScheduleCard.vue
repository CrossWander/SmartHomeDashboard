<script setup lang="ts">
// «Світло і заряд по годинах» (G2 of the design canvas): the DTEK schedule of the queue set in «Налаштування» hour by
// hour, with what the charge will be then. On «Огляд» it counts every station of the house, on a station's page that
// one. Without a queue nothing, or with askQueue (on «Огляд») a field for it: the user did not find it in «Налаштування».
// «Змінити чергу» opens the same field with the queue in it.
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { batteryOf, houseForecast, type Battery } from '../devices/core/hourly'
import { clock } from '../devices/core/runway'
import { lightAt, useSchedule, validQueue } from '../devices/core/schedule'
import type { Station } from '../devices/core/station'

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

const batteries = computed(() => props.stations.map((st) => batteryOf(st, now.value)).filter((b): b is Battery => b !== null))
const many = computed(() => props.stations.length > 1)
const f = computed(() => {
  const live = props.stations.filter((st) => st.status.value && st.state.value === 'connected')
  const lightNow = live.length ? live.some((st) => st.status.value!.gridHz > 0) : null
  return houseForecast(days.value, now.value, lightNow, batteries.value)
})

// With no hours to show: loading, failed, or no such queue.
const problem = computed(() => {
  if (state.value === 'no-queue') return `У графіку ДнЕМ немає черги ${queue.value}.`
  if (f.value.columns.length) return ''
  if (state.value === 'error') return 'Не вдалося завантажити графік. Спробую знову за 15 хв.'
  return fetched.value ? 'Графіка на сьогодні ще немає.' : 'Завантажую графік…'
})

const why = computed(() =>
  f.value.charge === 'offline'
    ? `${many.value ? 'Жодна станція не на зв’язку' : 'Станція не на зв’язку'} з сайтом — тому заряд по годинах не рахую. Підключіть її, і він з’явиться тут.`
    : 'Ще не знаю, скільки станція бере сама, — заряд по годинах порахую після першого відключення, яке побачить сайт.',
)
const footnote = computed(() => {
  if (f.value.charge === 'offline')
    return 'Графік світла від ДТЕК видно завжди. Заряд по годинах сайт рахує з того, що станція показує зараз, тож без зв’язку з нею цифр не буде.'
  if (f.value.charge === 'unknown') return ''
  const load = batteries.value.reduce((a, b) => a + b.loadW, 0)
  const own = batteries.value.reduce((a, b) => a + b.ownW!, 0)
  const m = batteries.value.length > 1
  return `Заряд — прогноз, не запис: скільки буде ${m ? 'в станціях' : 'в станції'} о тій годині, якщо прилади братимуть стільки ж, як зараз (~${load} W), а ${m ? 'станції самі' : 'станція сама'} ~${own} W. Сайт перераховує його щохвилини.`
})
// The aggregator gets tomorrow only once DTEK publishes it: the hours then stop at midnight, and the card says why.
const noTomorrow = computed(() => lightAt(days.value, new Date(now.value).setHours(24, 0, 0, 0)) === null)
// As wide as the hours need: a few fit a phone, fifteen scroll sideways.
const cols = computed(() => {
  const n = f.value.columns.length
  return { gridTemplateColumns: `130px repeat(${n}, minmax(52px, 1fr))`, minWidth: `${130 + n * 58}px` }
})
const span = (g: { from: number; to: number }) => ({ gridColumn: `${g.from + 2} / ${g.to + 2}` })
</script>

<template>
  <section v-if="queue || askQueue" class="card stack" aria-labelledby="sch-h">
    <div class="head">
      <h2 id="sch-h">{{ queue ? `Світло і заряд по годинах · черга ${queue}` : 'Графік відключень ДТЕК' }}</h2>
      <div v-if="queue" class="tools">
        <span v-if="fetched" class="when">графік оновлено {{ clock(new Date(fetched)) }}</span>
        <button v-if="!editing" type="button" class="ghost" @click="edit">Змінити чергу</button>
      </div>
    </div>
    <p v-if="!queue" class="ask">Вкажіть свою чергу — тут з’явиться світло по годинах на сьогодні й завтра, а сайт сам підставлятиме, коли повернеться світло і чи вистачить заряду станції.</p>
    <form v-if="!queue || editing" class="row" @submit.prevent="setQueue">
      <label for="queue-here" class="muted">Черга</label>
      <input id="queue-here" v-model="typed" type="text" inputmode="decimal" maxlength="5" placeholder="напр. 14.1" :aria-invalid="typedWrong" />
      <button type="submit">{{ queue ? 'Зберегти' : 'Показати графік' }}</button>
      <button v-if="queue" type="button" class="ghost" @click="editing = false">Скасувати</button>
      <a href="https://www.dtek-dnem.com.ua/ua/shutdowns" target="_blank" rel="noopener">Як дізнатися свою чергу</a>
    </form>
    <p v-if="typedWrong" class="foot warn">Черга записується так: 14.1 — номер, крапка, підчерга.</p>
    <p v-if="!queue" class="foot">Дніпро, ДнЕМ. Графік береться з відкритого джерела, ваша черга лишається в цьому браузері.</p>
    <p v-else-if="problem" class="problem">{{ problem }}</p>
    <template v-else>
      <p class="lead">
        {{ f.lead }}
        <template v-if="f.verdict"><b :class="f.verdict.ok ? 'ok' : 'warn'">{{ f.verdict.head }}</b> {{ f.verdict.text }}</template>
      </p>
      <div class="scroll">
        <div class="grid" :style="cols">
          <template v-for="g in f.groups" :key="g.from">
            <div class="tint" :style="span(g)" />
            <div class="gtitle" :style="span(g)">{{ g.title }}</div>
          </template>
          <div class="rl" style="grid-row: 3">Світло</div>
          <div class="rl" style="grid-row: 4">Заряд станції<small>очікуваний</small></div>
          <template v-for="(c, i) in f.columns" :key="c.t">
            <div class="time" :class="{ now: !i }" :style="{ gridColumn: i + 2 }">{{ c.label }}</div>
            <div class="icon" :style="{ gridColumn: i + 2 }">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" :stroke="c.light ? 'var(--ok)' : 'var(--warn)'" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" role="img" :aria-label="`${c.label}: ${c.light ? 'світло є' : 'без світла'}`">
                <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.2h5c0-.9.4-1.7 1.1-2.2A6 6 0 0 0 12 3z" />
                <path v-if="!c.light" d="M4 4l16 16" />
              </svg>
            </div>
            <div v-if="c.soc !== null" class="charge" :style="{ gridColumn: i + 2 }">
              <span class="pct" :class="{ warn: c.note }">{{ i ? '≈' : '' }}{{ c.soc }} %</span>
              <span class="bar"><i :style="{ width: `${c.soc}%` }" /></span>
              <span class="note">{{ c.note }}</span>
            </div>
          </template>
          <p v-if="f.charge !== 'ok'" class="why">{{ why }}</p>
        </div>
      </div>
      <p v-if="noTomorrow" class="foot">Графік на завтра ДТЕК ще не опублікував — години додадуться, щойно він з’явиться.</p>
      <p v-if="footnote" class="foot">{{ footnote }}</p>
    </template>
  </section>
</template>

<style scoped>
.head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 4px 12px; }
.head h2 { font-size: 18px; font-weight: 700; }
.when { font-size: 13px; color: var(--muted); }
.tools { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; }
.problem { margin: 0; font-size: 15px; color: var(--text-2); }
.lead { margin: 0; font-size: 17px; line-height: 1.5; }
.lead b { font-weight: 600; }
.ok { color: var(--ok); }
.warn { color: var(--warn); }
/* Fifteen columns do not fit a phone: the hours scroll sideways, as a weather forecast does. */
.scroll { overflow-x: auto; }
.grid { display: grid; align-items: center; }
.tint { grid-row: 1 / 5; align-self: stretch; border-radius: 14px; background: #2A2113; }
.gtitle { grid-row: 1; padding: 10px 4px 2px; text-align: center; font-size: 13px; font-weight: 600; color: var(--warn); }
.rl { grid-column: 1; font-size: 14px; line-height: 1.3; color: var(--text-2); }
.rl small { display: block; font-size: 12px; color: var(--muted); }
.time { grid-row: 2; padding: 8px 0 6px; text-align: center; font-size: 14px; color: var(--text-2); }
.time.now { font-weight: 700; color: var(--text); }
.icon { grid-row: 3; display: flex; justify-content: center; padding: 4px 0; }
.charge { grid-row: 4; display: flex; flex-direction: column; align-items: center; gap: 5px; padding: 6px 0 12px; }
.pct { font-size: 15px; font-weight: 600; }
.bar { width: 34px; height: 4px; border-radius: 2px; background: var(--line); overflow: hidden; }
.bar i { display: block; height: 4px; background: var(--text-2); }
.note { min-height: 15px; font-size: 12px; color: var(--warn); white-space: nowrap; }
.why { grid-row: 4; grid-column: 2 / -1; position: relative; margin: 6px 8px 12px; padding: 12px 16px; border-radius: 12px; background: var(--raised); font-size: 14px; color: var(--text-2); text-align: center; }
.foot { margin: 0; font-size: 13px; line-height: 1.5; color: var(--muted); }
.foot.warn { color: var(--warn); }
.ask { margin: 0; max-width: 760px; font-size: 15px; color: var(--text-2); }
.row { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
.row input { width: 140px; min-height: 44px; padding: 0 14px; border-radius: 10px; border: 1px solid #333842; background: var(--bg); color: var(--text); font: 600 17px var(--display); }
.row a { display: inline-flex; align-items: center; min-height: 44px; font-size: 14px; font-weight: 600; text-decoration: none; }
</style>
