<script setup lang="ts">
// What the station says about itself on «Діагностика»: its battery, the full capacity it counts now, the firmware.
import { computed } from 'vue'
import type { Settings, Status } from '../devices/fossibot/protocol'
import { num, tr } from '../i18n/tr'

const p = defineProps<{ status: Status | null; settings: Settings | null }>()
const full = computed(() => {
  const ah = p.status?.fullAh
  if (!ah) return null
  const of = p.settings?.battery?.ah
  return [tr`${num(ah)} А·год`, of && tr`${Math.round((ah / of) * 100)} % паспортної`].filter(Boolean).join(' · ')
})
</script>

<template>
  <div v-if="settings || status" class="rows">
    <div v-if="settings?.battery"><span>{{ tr`Батарея` }}</span><b>{{ tr`${settings.battery.type} · ${settings.battery.ah} А·год за паспортом` }}</b></div>
    <div v-if="full"><span>{{ tr`Повна ємність, як її рахує станція` }}</span><b>{{ full }}</b></div>
    <div v-if="settings?.firmware.length">
      <span>{{ tr`Прошивка: ${settings.firmware.map((f) => f.part).join(' · ')}` }}</span>
      <b>{{ settings.firmware.map((f) => (f.hw ? tr`${f.sw} (плата ${f.hw})` : f.sw)).join(' · ') }}</b>
    </div>
  </div>
  <p v-else class="muted">{{ tr`Дані про станцію з’являться після підключення.` }}</p>
</template>

<style scoped>
.rows { font-size: 14px; }
/* A value that does not fit beside its label goes under it, to the right: at 320 px rather than pushing the page sideways. */
.rows div { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 8px; padding: 8px 0; border-bottom: 1px solid var(--line); }
.rows div:last-child { border-bottom: 0; }
.rows span { color: var(--text-2); }
.rows b { margin-left: auto; text-align: right; }
p { margin: 0; font-size: 14px; }
</style>
