<script setup lang="ts">
// What the station says about itself on «Діагностика»: its battery, the full capacity it counts now, the firmware.
import { computed } from 'vue'
import type { Settings, Status } from '../devices/fossibot/protocol'

const p = defineProps<{ status: Status | null; settings: Settings | null }>()
const dec = (v: number) => String(v).replace('.', ',')
const full = computed(() => {
  const ah = p.status?.fullAh
  if (!ah) return null
  const of = p.settings?.battery?.ah
  return `${dec(ah)} А·год${of ? ` · ${Math.round((ah / of) * 100)} % паспортної` : ''}`
})
</script>

<template>
  <div v-if="settings || status" class="rows">
    <div v-if="settings?.battery"><span>Батарея</span><b>{{ settings.battery.type }} · {{ settings.battery.ah }} А·год за паспортом</b></div>
    <div v-if="full"><span>Повна ємність, як її рахує станція</span><b>{{ full }}</b></div>
    <div v-if="settings?.firmware.length">
      <span>Прошивка: {{ settings.firmware.map((f) => f.part).join(' · ') }}</span>
      <b>{{ settings.firmware.map((f) => (f.hw ? `${f.sw} (плата ${f.hw})` : f.sw)).join(' · ') }}</b>
    </div>
  </div>
  <p v-else class="muted">Дані про станцію з’являться після підключення.</p>
</template>

<style scoped>
.rows { font-size: 14px; }
.rows div { display: flex; justify-content: space-between; gap: 8px; padding: 8px 0; border-bottom: 1px solid var(--line); }
.rows div:last-child { border-bottom: 0; }
.rows span { color: var(--text-2); }
.rows b { white-space: nowrap; }
p { margin: 0; font-size: 14px; }
</style>
