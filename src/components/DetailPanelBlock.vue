<script setup lang="ts">
// «Панель показників» of the detailed station page, fed from its block's station.
import { computed } from 'vue'
import { batteryDraw, forecastDraw } from '../devices/core/energy'
import { useStation } from '../devices/core/stations'
import DetailPanel from './DetailPanel.vue'

const { status, settings, lastUpdate, history, driver, live } = useStation()
const stale = computed(() => !live.value)
const draw = computed(() => batteryDraw(history.value, driver.capacityWh, lastUpdate.value ?? 0))
const instant = computed(() => (status.value ? forecastDraw(status.value, driver.capacityWh) : null))
</script>

<template>
  <DetailPanel v-if="status" :class="{ dim: stale }" :status="status" :settings="settings" :stale="stale" :draw="instant ?? draw" :as-of="lastUpdate" />
</template>

<style scoped>
.dim { filter: var(--stale); }
</style>
