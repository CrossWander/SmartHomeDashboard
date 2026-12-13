<script setup lang="ts">
// "Огляд дому" (mockup 1): is there power, what needs attention, the schedule, the devices. The scenarios are on the
// site's «Налаштування»: they are settings, not something to look over.
import { computed } from 'vue'
import { cloud } from '../devices/core/cloud/cloud'
import { homeOverview, useStationInputs } from '../devices/core/overview'
import { useStation, useStations } from '../devices/core/stations'
import ConnectionBar from './ConnectionBar.vue'
import DevicesSection from './DevicesSection.vue'
import ScheduleCard from './ScheduleCard.vue'

defineProps<{ mode: 'simple' | 'detail' }>()
const { live, id } = useStation()
const { select } = useStations()
// The whole house: every station counts, not only the one opened last.
const inputs = useStationInputs()
const home = computed(() => homeOverview(inputs.value.map((x) => x.input)))
const banner = computed(() => home.value.banner)
const attention = computed(() => home.value.attention)
const stats = computed(() => home.value.stats)

const num = (v: number, digits?: number) => (digits === undefined ? String(v) : v.toFixed(digits)).replace('.', ',')
</script>

<template>
  <ConnectionBar v-if="!live" />

  <section class="card now" :class="banner.tone" aria-labelledby="now-h">
    <div class="say">
      <span class="badge" aria-hidden="true">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <path d="M9 2v6M15 2v6" /><path d="M6 8h12v4a6 6 0 0 1-12 0z" /><path d="M12 18v4" /><path v-if="banner.tone !== 'on'" d="M3 3l18 18" />
        </svg>
      </span>
      <div>
        <h1 id="now-h">{{ banner.title }}</h1>
        <p>{{ banner.text }}</p>
        <p v-if="id === null && cloud.state.value === 'out'">Уже додавали на іншому пристрої? Увійдіть (значок угорі праворуч) — вона з’явиться тут.</p>
      </div>
    </div>
    <div class="stats">
      <div>
        <div class="k">Сонце</div>
        <div class="v">{{ stats ? `${stats.sunW} W` : '—' }}</div>
        <div class="n">{{ mode === 'simple' ? 'дають панелі зараз' : `DC-вхід ${stats?.many ? 'станцій' : 'станції'} · рег. 4` }}</div>
      </div>
      <div>
        <div class="k">Споживання</div>
        <div class="v">{{ stats ? `${stats.useW} W` : '—' }}</div>
        <div class="n">{{ mode === 'simple' ? (stats?.many ? 'віддають станції зараз' : 'віддає станція зараз') : `вихід ${stats?.many ? 'станцій' : 'станції'} · рег. 39` }}</div>
      </div>
      <div>
        <div class="k">{{ stats?.many ? 'Батарея станцій' : 'Батарея станції' }}</div>
        <div class="v">{{ stats ? `${num(stats.soc)} %` : '—' }}</div>
        <div class="n">{{ stats ? `${num(stats.kwh, 2)} з ${num(stats.capKwh, 2)} kWh` : 'немає даних' }}{{ mode === 'detail' ? ' · рег. 56' : '' }}</div>
      </div>
    </div>
  </section>

  <section v-if="attention.length" class="block" aria-labelledby="att-h">
    <h2 id="att-h">Потребує уваги · {{ attention.length }}</h2>
    <div class="list">
      <div v-for="(a, i) in attention" :key="i" class="att">
        <span class="mark" :class="a.tone" aria-hidden="true">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path :d="a.tone === 'err' ? 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M9 9l6 6M15 9l-6 6' : 'M12 3l10 18H2zM12 10v5M12 18v.5'" />
          </svg>
        </span>
        <div class="what">
          <div class="t">{{ a.title }}</div>
          <div class="d">{{ a.text }}</div>
        </div>
        <a class="secondary" href="#station" @click="select(inputs[a.at].st)">Відкрити</a>
      </div>
    </div>
  </section>

  <ScheduleCard :stations="inputs.map((x) => x.st)" ask-queue />

  <DevicesSection :mode="mode" />
</template>

<style scoped>
.now { display: flex; flex-wrap: wrap; gap: 24px; padding: 24px; }
.say { flex: 2 1 420px; display: flex; align-items: flex-start; gap: 16px; min-width: 0; }
.badge { display: flex; align-items: center; justify-content: center; flex: none; width: 52px; height: 52px; border-radius: 16px; background: var(--raised); color: var(--muted); }
.now.off .badge { background: var(--warn-soft); color: var(--warn); }
.now.on .badge { background: var(--ok-bg); color: var(--ok); }
h1 { font-size: 26px; font-weight: 800; line-height: 1.25; letter-spacing: -0.01em; }
.say p { margin: 8px 0 0; font-size: 15px; color: var(--text-2); line-height: 1.5; }
.stats { flex: 1 1 380px; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
.k { font-size: 13px; color: var(--muted); }
.v { font-family: var(--display); font-size: 26px; font-weight: 700; }
.n { font-size: 12px; color: var(--muted); }

.block { display: flex; flex-direction: column; gap: 12px; }
.head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; }
.list { display: flex; flex-direction: column; border-radius: 16px; overflow: hidden; border: 1px solid var(--line); background: var(--surface); }
.att { display: flex; flex-wrap: wrap; align-items: center; gap: 14px 16px; padding: 16px 18px; border-bottom: 1px solid var(--line); }
.att:last-child { border-bottom: 0; }
.mark { flex: none; display: flex; }
.mark.warn { color: var(--warn); }
.mark.err { color: var(--err); }
.att .what { flex: 1 1 420px; min-width: 0; }
.t { font-weight: 600; font-size: 15px; }
.d { font-size: 14px; color: var(--text-2); line-height: 1.45; }
p { margin: 0; }
</style>
