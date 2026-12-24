<script setup lang="ts">
// "Пристрої" of mockup 1: device cards by group — a card per station; Home Assistant devices will come in as the same DeviceCard.
import { computed, ref } from 'vue'
import { stationCard, useStationInputs } from '../devices/core/overview'
import { useStations } from '../devices/core/stations'
import { arcPath } from '../devices/fossibot/flow'
import { flowView } from './flowView'

defineProps<{ mode: 'simple' | 'detail' }>()
const stations = useStations()
const inputs = useStationInputs()
const cards = computed(() =>
  // The new visitor's station-to-be is no device yet: «Додати станцію» stands for it.
  inputs.value.filter(({ input }) => !input.blank).map(({ st, input }) => {
    const card = stationCard(input)
    const drawn = input.status !== null && flowView.value !== 'text'
    // The arcs already show the input and the output: the detailed rows do not say them again in words.
    const details = drawn ? card.details.filter((r) => r.k !== 'Вхід' && r.k !== 'Вихід') : card.details
    return { st, status: drawn ? input.status : null, live: input.state === 'connected', ...card, details }
  }),
)

// The small «Дуги» of a card: the charge ring, what comes in on the left, what goes out on the right.
const CIRC = 2 * Math.PI * 34
const ARC = { r: 44, c: 48, minDeg: 14 }
const dash = (soc: number) => `${((soc / 100) * CIRC).toFixed(1)} ${CIRC.toFixed(1)}`
const ringColor = (soc: number) => (soc <= 20 ? 'var(--err-fill)' : 'var(--ok-fill)')

// Another station: picked in the browser's device list right from here (the list opens only on a tap), then opened.
const adding = ref(false)
const addError = ref('')
async function add() {
  adding.value = true
  const why = await stations.add()
  adding.value = false
  addError.value = why ?? ''
  if (why === null) location.hash = '#station'
}

// Status icons of the mockup, by tone.
const ICON = {
  ok: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M8 12l3 3 5-6',
  info: 'M13 2L4 14h7l-1 8 9-12h-7z',
  warn: 'M12 3l10 18H2zM12 10v5M12 18v.5',
  err: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M9 9l6 6M15 9l-6 6',
  idle: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M8 12h8',
} as const
</script>

<template>
  <section class="devices" aria-labelledby="dev-h">
    <div>
      <h2 id="dev-h">Пристрої · {{ cards.length }}</h2>
      <!-- Both texts in one cell, the other mode's hidden: the line keeps its height, so switching the mode does not move the cards. -->
      <div class="hint">
        <span :class="{ off: mode !== 'simple' }">Потрібні всі цифри? Увімкніть «Деталі» угорі.</span>
        <span :class="{ off: mode !== 'detail' }">Показано всі цифри. Менше — вимкніть «Деталі» угорі.</span>
      </div>
    </div>

    <div class="group">
      <h3>Енергія <span>{{ cards.length }}</span></h3>
      <div class="cards">
        <a v-for="d in cards" :key="stations.list.value.indexOf(d.st)" class="device" :href="d.href" @click="stations.select(d.st)">
          <div class="who">
            <span class="icon" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="8" width="18" height="12" rx="3" /><path d="M8 8V5h8v3" /><path d="M12.5 11l-2 4h3l-2 3" /></svg></span>
            <div class="names">
              <div class="name">{{ d.name }}</div>
              <div class="sub">{{ d.sub }}</div>
            </div>
          </div>
          <div class="state" :class="d.tone"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="ICON[d.tone]" /></svg>{{ d.word }}</div>
          <div>
            <div v-if="d.status" class="mini" :class="{ faded: !d.live }">
              <!-- «Дуги впритул»: the arcs hug the ring, no track behind them — an empty track read as a second ring. -->
              <svg viewBox="0 0 96 96" role="img" :aria-label="`Заряд ${Math.round(d.status.soc)} %; вхід ${d.status.inTotal} W; вихід ${d.status.outTotal} W`">
                <circle cx="48" cy="48" r="34" stroke="var(--line)" stroke-width="9" fill="none" />
                <circle cx="48" cy="48" r="34" :stroke="ringColor(d.status.soc)" stroke-width="9" fill="none" stroke-linecap="round" :stroke-dasharray="dash(d.status.soc)" transform="rotate(-90 48 48)" />
                <path v-if="d.status.inTotal > 0" :d="arcPath(d.status.inTotal, 'in', ARC)!" stroke="var(--info-fill)" stroke-width="5" stroke-linecap="round" fill="none" />
                <path v-if="d.status.outTotal > 0" :d="arcPath(d.status.outTotal, 'out', ARC)!" stroke="var(--warn-fill)" stroke-width="5" stroke-linecap="round" fill="none" />
                <text x="48" y="54.5" text-anchor="middle" class="pct">{{ Math.round(d.status.soc) }}%</text>
              </svg>
              <div class="flows">
                <span :class="{ in: d.status.inTotal > 0 }">Вхід <b>{{ d.status.inTotal }} W</b></span>
                <span :class="{ out: d.status.outTotal > 0 }">Вихід <b>{{ d.status.outTotal }} W</b></span>
              </div>
            </div>
            <div v-else class="value">{{ d.value }}</div>
            <div class="note">{{ d.note }}</div>
          </div>
          <div v-if="mode === 'detail' && (d.details.length || d.tech)" class="details">
            <div v-for="r in d.details" :key="r.k"><span>{{ r.k }}</span><span>{{ r.v }}</span></div>
            <div v-if="d.tech" class="tech">{{ d.tech }}</div>
          </div>
          <div class="foot">
            <span v-if="d.lock" class="lock"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>Лише перегляд</span>
            <svg class="go" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
          </div>
        </a>
        <div class="device add">
          <button type="button" class="ghost" :disabled="adding" @click="add">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>Додати станцію
          </button>
          <p class="note">{{ addError || (cards.length ? 'Ще одна станція поруч — виберіть її у списку Bluetooth. У кожної своя історія.' : 'Станція поруч — виберіть її у списку Bluetooth.') }}</p>
        </div>
        <div class="device later">Інвертор, батарея дому, розетки й інші пристрої з’являться тут після підключення Home Assistant — такою самою карткою.</div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.devices { display: flex; flex-direction: column; gap: 18px; }
h2 { font-size: 22px; }
.hint { display: grid; margin-top: 4px; font-size: 13px; color: var(--muted); }
.hint > span { grid-area: 1 / 1; }
.hint .off { visibility: hidden; }
.group { display: flex; flex-direction: column; gap: 10px; }
h3 { display: flex; align-items: baseline; gap: 8px; font-family: inherit; font-size: 14px; font-weight: 600; color: var(--text-2); text-transform: uppercase; letter-spacing: 0.06em; }
h3 span { font-weight: 500; color: var(--muted); }
.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 12px; }
.device { display: flex; flex-direction: column; gap: 12px; padding: 18px; border-radius: 16px; background: var(--surface); border: 1px solid var(--line); }
.who { display: flex; align-items: center; gap: 12px; }
.icon { display: flex; align-items: center; justify-content: center; flex: none; width: 42px; height: 42px; border-radius: 12px; background: var(--raised); color: var(--text-2); }
.names { flex: 1; min-width: 0; }
/* Whole, on a second line when there is no room: its end is what tells two stations apart. */
.name { font-weight: 600; font-size: 15px; overflow-wrap: anywhere; }
.sub { font-size: 13px; color: var(--muted); overflow-wrap: anywhere; }
.state { display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 600; }
.state.ok { color: var(--ok); }
.state.info { color: var(--info); }
.state.warn { color: var(--warn); }
.state.err { color: var(--err); }
.state.idle { color: var(--muted); }
.value { font-family: var(--display); font-size: 30px; font-weight: 700; line-height: 1; }
.note { margin-top: 6px; font-size: 13px; color: var(--muted); }
.mini { display: flex; align-items: center; gap: 16px; }
.mini svg { flex: none; width: 96px; height: 96px; }
.mini .pct { font: 800 18px var(--display); fill: var(--text); }
.mini.faded svg { filter: var(--stale); }
.flows { display: flex; flex-direction: column; gap: 6px; font-size: 13px; color: var(--muted); }
.flows b { display: block; font: 700 20px var(--display); color: var(--text-2); }
.flows .in b { color: var(--info); }
.flows .out b { color: var(--warn); }
.details { display: flex; flex-direction: column; gap: 6px; padding-top: 12px; border-top: 1px solid var(--line); font-size: 13px; }
.details div { display: flex; justify-content: space-between; gap: 10px; }
.details span:first-child { color: var(--muted); }
.details span:last-child { color: var(--text-2); text-align: right; }
.details .tech { font-family: ui-monospace, Consolas, monospace; font-size: 12px; color: var(--muted-2); margin-top: 2px; }
.foot { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: auto; min-height: 44px; padding-top: 8px; border-top: 1px solid var(--line); }
.lock { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; color: var(--muted); }
a.device { color: inherit; text-decoration: none; transition: border-color 0.15s, background-color 0.15s; }
a.device:hover { border-color: var(--line-3); background: var(--hover); }
.go { margin-left: auto; color: var(--muted); }
a.device:hover .go { color: var(--link); }
.add { justify-content: center; align-items: center; text-align: center; border-style: dashed; border-color: var(--line-3); background: transparent; }
.add button { display: inline-flex; align-items: center; gap: 8px; }
.add .note { margin: 0; line-height: 1.45; }
.later { justify-content: center; text-align: center; border-style: dashed; border-color: var(--line-3); background: transparent; font-size: 14px; color: var(--muted); line-height: 1.45; }
</style>
