<script setup lang="ts">
// "Енергія": what the station gave and took by day, how long the grid was off, the latest outages.
// Counted from the minutes the site recorded: while it is closed nothing is recorded, and that is said.
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { capacityLog, capacityTile } from '../devices/core/capacity'
import { costCard, gridKWh, parseTariff, tariff, zones } from '../devices/core/cost'
import { dailyEnergy } from '../devices/core/history'
import { lossCard, losses, overall } from '../devices/core/losses'
import { loadDays, monthRows } from '../devices/core/months'
import { stationLabels, useStationInputs } from '../devices/core/overview'
import { formatDuration } from '../devices/core/runway'
import { useStation } from '../devices/core/stations'
import OutagesCard, { day } from './OutagesCard.vue'

const { driver, history, wear, id } = useStation()
const now = ref(Date.now())
let tick = 0
onMounted(() => (tick = window.setInterval(() => (now.value = Date.now()), 60_000)))
onUnmounted(() => clearInterval(tick))

const days = computed(() => dailyEnergy(history.value, now.value))
const weekLosses = computed(() => losses(history.value, driver.capacityWh))
const loss = computed(() => lossCard(weekLosses.value))
const cost = computed(() => costCard(gridKWh(history.value, now.value), parseTariff(tariff.value), overall(weekLosses.value), zones.value))
const hh = (h: number) => `${String(h).padStart(2, '0')}:00`
// A new zone: the night first, as two-zone meters have it, then the morning peak of three-zone ones.
const addZone = () => zones.value.push(zones.value.length ? { from: 8, to: 11, uah: '' } : { from: 23, to: 7, uah: '' })
const zoned = computed(() => zones.value.some((z) => z.from !== z.to && parseTariff(z.uah) !== null))
// Read again every minute: the station records it while connected, a page open meanwhile sees the day's value.
const capacity = computed(() => (now.value && id.value ? capacityTile(capacityLog(id.value)) : null))
// Read again as the history grows: the station keeps each day's totals while it records.
const months = computed(() =>
  history.value && id.value ? monthRows(loadDays(id.value), parseTariff(tariff.value), now.value, zones.value) : [],
)
const today = computed(() => days.value[0])
const num = (v: number) => v.toFixed(2).replace('.', ',')
const kwh = (v: number) => `${num(v)} kWh`
const cycles = computed(() => wear.value && (wear.value.pct / 100).toFixed(wear.value.pct < 1000 ? 2 : 1).replace('.', ','))
const name = (t: number) => {
  const w = day(t, now.value)
  return w[0].toUpperCase() + w.slice(1)
}
// Several stations: the figures are the shown one's, so it is named, as «Огляд» names them.
const inputs = useStationInputs()
const shownStation = useStation()
const who = computed(() => {
  const list = inputs.value.map((x) => x.input)
  return list.length > 1 ? stationLabels(list)[inputs.value.findIndex((x) => x.st === shownStation)] : null
})
</script>

<template>
  <section class="card" aria-labelledby="en-h">
    <h2 id="en-h">Енергія сьогодні{{ who ? ` · ${who}` : '' }}</h2>
    <div class="stats">
      <div><div class="k">Віддала станція</div><div class="v">{{ kwh(today.outKWh) }}</div><div class="n">приладам, що від неї живляться</div></div>
      <div><div class="k">Прийняла</div><div class="v">{{ kwh(today.inKWh) }}</div><div class="n">від мережі й сонця</div></div>
      <div><div class="k">Без світла</div><div class="v">{{ formatDuration(today.offMin) }}</div><div class="n">за даними станції</div></div>
    </div>
    <p class="note">
      Пораховано за {{ formatDuration(today.recordedMin) }} — лише поки сайт був відкритий і станцію підключено.
    </p>
  </section>

  <section class="card" aria-labelledby="week-h">
    <h2 id="week-h">За тиждень</h2>
    <table>
      <thead>
        <tr><th scope="col">День</th><th scope="col">Віддала, kWh</th><th scope="col">Прийняла, kWh</th><th scope="col">Без світла</th></tr>
      </thead>
      <tbody>
        <tr v-for="d in days" :key="d.day">
          <th scope="row">{{ name(d.day) }}<span>{{ d.recordedMin ? `записано ${formatDuration(d.recordedMin)}` : 'немає даних' }}</span></th>
          <td>{{ d.recordedMin ? num(d.outKWh) : '—' }}</td>
          <td>{{ d.recordedMin ? num(d.inKWh) : '—' }}</td>
          <td>{{ d.recordedMin || d.offMin ? formatDuration(d.offMin) : '—' }}</td>
        </tr>
      </tbody>
    </table>
  </section>

  <section v-if="months.length" class="card" aria-labelledby="months-h">
    <h2 id="months-h">По місяцях</h2>
    <div class="scroll">
      <table>
        <thead>
          <tr>
            <th scope="col">Місяць</th><th scope="col">Віддала, kWh</th><th scope="col">Прийняла, kWh</th><th scope="col">Без світла</th>
            <th v-if="parseTariff(tariff) !== null" scope="col">Зарядка</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="m in months" :key="m.key">
            <th scope="row">{{ m.month }}<span>{{ m.days }}</span></th>
            <td>{{ m.out }}</td>
            <td>{{ m.in }}</td>
            <td>{{ m.off }}</td>
            <td v-if="parseTariff(tariff) !== null">{{ m.cost }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p class="note">
      Лише поки сайт був відкритий і станцію підключено. Сайт зберігає підсумок кожного дня окремо від історії, тож місяці
      лишаються й після тижня.<template v-if="parseTariff(tariff) !== null">
        Зарядка — за {{ zoned ? 'нинішніми тарифами' : 'нинішнім тарифом' }}.</template>
    </p>
  </section>

  <section class="card" aria-labelledby="loss-h">
    <h2 id="loss-h">Втрати за тиждень</h2>
    <div class="stats">
      <div v-for="s in loss.stats" :key="s.k"><div class="k">{{ s.k }}</div><div class="v">{{ s.v }}</div><div class="n">{{ s.n }}</div></div>
    </div>
    <p class="note">{{ loss.note }}</p>
  </section>

  <section class="card" aria-labelledby="cost-h">
    <h2 id="cost-h">Вартість зарядки</h2>
    <div class="stats">
      <div v-for="s in cost.stats" :key="s.k"><div class="k">{{ s.k }}</div><div class="v">{{ s.v }}</div><div class="n">{{ s.n }}</div></div>
    </div>
    <p v-for="z in cost.zones" :key="z" class="zones">{{ z }}</p>
    <div class="tariff">
      <label for="tariff">Тариф, грн за kWh</label>
      <input id="tariff" v-model.lazy="tariff" type="text" inputmode="decimal" maxlength="6" placeholder="4,32" />
    </div>
    <fieldset class="zone-list">
      <legend>Зони з іншою ціною</legend>
      <div v-for="(z, i) in zones" :key="i" class="zone">
        <span>з</span>
        <select v-model.number="z.from" :aria-label="`Зона ${i + 1}: з`">
          <option v-for="h in 24" :key="h" :value="h - 1">{{ hh(h - 1) }}</option>
        </select>
        <span>до</span>
        <select v-model.number="z.to" :aria-label="`Зона ${i + 1}: до`">
          <option v-for="h in 24" :key="h" :value="h - 1">{{ hh(h - 1) }}</option>
        </select>
        <input
          v-model.lazy="z.uah"
          type="text"
          inputmode="decimal"
          maxlength="6"
          :aria-label="`Зона ${i + 1}: грн за kWh`"
          :aria-invalid="z.uah.trim() !== '' && parseTariff(z.uah) === null"
        />
        <span>грн</span>
        <button type="button" class="ghost x" :aria-label="`Прибрати зону ${hh(z.from)}–${hh(z.to)}`" @click="zones.splice(i, 1)">✕</button>
      </div>
      <button type="button" class="ghost" @click="addZone">+ Додати зону</button>
      <p class="hint">Без зон — один тариф на всю добу. Години поза зонами — за основним тарифом.</p>
    </fieldset>
    <p class="note">{{ cost.note }}</p>
  </section>

  <section v-if="wear" class="card" aria-labelledby="bat-h">
    <h2 id="bat-h">Батарея</h2>
    <div class="stats" :class="{ four: capacity }">
      <div v-if="capacity"><div class="k">Ємність</div><div class="v">{{ capacity.v }}</div><div class="n">{{ capacity.n }}</div></div>
      <div><div class="k">Повних циклів</div><div class="v">{{ cycles }}</div><div class="n">≈ {{ kwh(((wear.pct / 100) * driver.capacityWh) / 1000) }} віддала батарея</div></div>
      <div><div class="k">Рахується з</div><div class="v">{{ name(wear.since) }}</div><div class="n">перший запис станції на цьому пристрої</div></div>
      <div><div class="k">Ресурс LiFePO4</div><div class="v">2500–3500</div><div class="n">циклів до 80 % ємності, за даними FOSSiBOT</div></div>
    </div>
    <p class="note">
      Станція сама циклів не рахує. Сайт складає, скільки заряду віддала батарея; поки сайт закритий, видно лише різницю до
      і після, тож насправді циклів може бути трохи більше.
      <template v-if="capacity">Ємність рахує сама станція; сайт записує її раз на день і порівнює з першим записом.</template>
    </p>
  </section>

  <OutagesCard />

  <p class="sub">Потік енергії всього дому — сонце, мережа, інвертор — з’явиться з Home Assistant.</p>
</template>

<style scoped>
h2 { margin-bottom: 14px; }
.stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
.k { font-size: 13px; color: var(--muted); }
.v { font-family: var(--display); font-size: 26px; font-weight: 700; }
.n { font-size: 12px; color: var(--muted); }
.stats.four { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.zones { margin: 14px 0 0; font-size: 14px; }
.tariff { display: flex; align-items: center; gap: 12px; margin-top: 14px; font-size: 14px; color: var(--muted); }
.tariff input { width: 100px; min-height: 44px; padding: 0 14px; border-radius: 10px; border: 1px solid var(--line-2); background: var(--bg); color: var(--text); font: 600 17px var(--display); }
.zone-list { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; margin: 14px 0 0; padding: 0; border: 0; font-size: 14px; color: var(--muted); }
.zone-list legend { padding: 0; margin-bottom: 8px; }
.zone { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.zone select, .zone input { min-height: 44px; padding: 0 10px; border-radius: 10px; border: 1px solid var(--line-2); background: var(--bg); color: var(--text); font: 600 15px var(--display); }
.zone input { width: 80px; }
.zone input[aria-invalid='true'] { border-color: var(--err); }
.x { min-width: 44px; padding: 0; }
.hint { margin: 0; font-size: 13px; }
.note { margin: 14px 0 0; }
table { width: 100%; border-collapse: collapse; font-size: 14px; }
th, td { padding: 10px 8px; text-align: right; border-top: 1px solid var(--line); }
td { white-space: nowrap; }
td:last-child { white-space: normal; }
thead th { border-top: 0; padding-top: 0; font-size: 12px; font-weight: 600; color: var(--muted); }
th:first-child { text-align: left; padding-left: 0; }
td:last-child, th:last-child { padding-right: 0; }
tbody th { font-weight: 600; }
tbody th span { display: block; font-size: 12px; font-weight: 400; color: var(--muted); }
/* «По місяцях»: five columns of figures do not fit a narrow phone; there it scrolls sideways in its card, a cost on one line. */
.scroll { overflow-x: auto; }
@media (max-width: 389px) { .scroll td:last-child { white-space: nowrap; } }
.sub { margin: 0; font-size: 14px; color: var(--muted); }
@media (max-width: 600px) {
  .stats, .stats.four { grid-template-columns: 1fr 1fr; }
  .v { font-size: 22px; }
  th, td { padding: 10px 4px; font-size: 13px; }
}
</style>
