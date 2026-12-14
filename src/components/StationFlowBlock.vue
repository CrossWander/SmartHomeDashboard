<script setup lang="ts">
// «Потоки енергії»: the drawing of the flows, or with «Текст» the runway card and the charge and power tiles.
import { computed } from 'vue'
import { batteryDraw, forecastDraw } from '../devices/core/energy'
import { useStation } from '../devices/core/stations'
import ChargeCard from './ChargeCard.vue'
import EnergyFlowCard from './EnergyFlowCard.vue'
import FlowCard from './FlowCard.vue'
import { flowView } from './flowView'
import RunwayCard from './RunwayCard.vue'

const { status, settings, lastUpdate, history, driver, live } = useStation()
// Readings stay on screen after the link drops, but must not look current.
const stale = computed(() => !live.value)
// What the battery really gives: the station reports only its outputs.
const draw = computed(() => batteryDraw(history.value, driver.capacityWh, lastUpdate.value ?? 0))
const instant = computed(() => (status.value ? forecastDraw(status.value, driver.capacityWh) : null))
</script>

<template>
  <template v-if="status">
    <!-- A drawing carries the runway in its own card; «Текст» keeps the runway card and the tiles. -->
    <EnergyFlowCard v-if="flowView !== 'text'" :status="status" :stale="stale" :as-of="lastUpdate" :limit="settings?.chargeLimit" :draw="draw" :instant="instant" />
    <div v-else class="stack">
      <RunwayCard :status="status" :stale="stale" :as-of="lastUpdate" :limit="settings?.chargeLimit" :instant="instant" />
      <div class="grid" :class="{ dim: stale }">
        <ChargeCard :status="status" :settings="settings" :stale="stale" />
        <FlowCard :status="status" :settings="settings" :stale="stale" :draw="draw" :instant="instant" />
      </div>
    </div>
  </template>
</template>

<style scoped>
.dim { filter: var(--stale); }
</style>
