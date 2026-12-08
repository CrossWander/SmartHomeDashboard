<script setup lang="ts">
import { computed } from 'vue'
import { batteryDraw, forecastDraw } from '../devices/core/energy'
import { useStation } from '../devices/core/stations'
import ChargeCard from './ChargeCard.vue'
import ConnectionInfo from './ConnectionInfo.vue'
import ConnectionLog from './ConnectionLog.vue'
import DetailPanel from './DetailPanel.vue'
import EnergyFlowCard from './EnergyFlowCard.vue'
import EventsCard from './EventsCard.vue'
import FlowCard from './FlowCard.vue'
import { flowView } from './flowView'
import Glossary from './Glossary.vue'
import MetricsTable from './MetricsTable.vue'
import OutagesCard from './OutagesCard.vue'
import RunwayCard from './RunwayCard.vue'
import ScheduleCard from './ScheduleCard.vue'
import StationChart from './StationChart.vue'
import StationSettingsList from './StationSettingsList.vue'

defineProps<{ mode: 'simple' | 'detail' }>()
const station = useStation()
const { state, status, settings, rejected, bytesIn, lastUpdate, history, driver } = station

// Readings stay on screen after the link drops, but must not look current.
const stale = computed(() => state.value !== 'connected')
const waiting = computed(() => state.value === 'connected' || state.value === 'reconnecting')
// What the battery really gives: the station reports only its outputs.
const draw = computed(() => batteryDraw(history.value, driver.capacityWh, lastUpdate.value ?? 0))
const instant = computed(() => (status.value ? forecastDraw(status.value, driver.capacityWh) : null))
</script>

<template>
  <!-- Layout of the mockups "2 · Пристрій — простий режим" and "3 · Пристрій — детальний режим". -->
  <div v-if="status && mode === 'simple'" class="stack">
    <!-- A drawing carries the runway in its own card; «Текст» keeps the runway card and the tiles. -->
    <EnergyFlowCard v-if="flowView !== 'text'" :status="status" :stale="stale" :as-of="lastUpdate" :limit="settings?.chargeLimit" :draw="draw" :instant="instant" />
    <template v-else>
      <RunwayCard :status="status" :stale="stale" :as-of="lastUpdate" :limit="settings?.chargeLimit" :instant="instant" />
      <div class="grid" :class="{ dim: stale }">
        <ChargeCard :status="status" :settings="settings" :stale="stale" />
        <FlowCard :status="status" :settings="settings" :stale="stale" :draw="draw" :instant="instant" />
      </div>
    </template>
    <ScheduleCard :stations="[station]" />
    <OutagesCard />
    <Glossary />
  </div>

  <div v-else-if="status" class="stack detail">
    <DetailPanel :class="{ dim: stale }" :status="status" :settings="settings" :stale="stale" :draw="instant ?? draw" />
    <StationChart />
    <div class="columns">
      <MetricsTable class="main" compact />
      <div class="side">
        <ConnectionInfo />
        <section class="card side-card" aria-labelledby="set-h">
          <div class="side-head">
            <h2 id="set-h">Налаштування станції</h2>
            <span class="chip"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>читання</span>
          </div>
          <StationSettingsList :settings="settings" />
        </section>
        <EventsCard />
      </div>
    </div>
  </div>

  <section v-else class="card empty">
    <div class="big muted">— %</div>
    <template v-if="waiting">
      <p>Станцію підключено, чекаю перші дані…</p>
      <p class="note">Отримано {{ bytesIn }} байт · відкинуто кадрів: {{ rejected }}</p>
      <p v-if="bytesIn >= 336" class="note warn">
        Дані надходять, але не розпізнаються — можливо, у станції інша версія протоколу. Надішліть розробнику ці два числа.
      </p>
    </template>
    <p v-else class="muted">Підключіть станцію, щоб побачити заряд і до котрої години його вистачить.</p>
    <ConnectionLog :open="waiting" />
  </section>
</template>

<style scoped>
.detail { gap: 18px; }
.empty p { margin: 12px 0 0; }
.dim { opacity: 0.55; }
.warn { color: var(--warn); }
/* Table on the left, link info on the right; they stack once the row gets too narrow. */
.columns { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 12px; }
.main { flex: 999 1 560px; min-width: 0; }
.side { flex: 1 1 320px; min-width: 0; display: flex; flex-direction: column; gap: 12px; }
.side-card { padding: 18px 20px; }
.side-head { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; margin-bottom: 8px; }
.chip { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; color: var(--muted); }
</style>
