<script lang="ts">
export const DEVICE_TABS = ['station', 'control', 'settings', 'history', 'all', 'diag'] as const
export type Tab = (typeof DEVICE_TABS)[number]
/** Tabs of the detailed mode only. */
export const DETAIL_ONLY: readonly Tab[] = ['all', 'diag']
</script>

<script setup lang="ts">
// The station's page (mockups 2 and 3), under the top menu: the way back, header, device tabs. Halcyon has a head of its
// own in place of the three; what is under it is the same.
import { computed } from 'vue'
import { useStation } from '../devices/core/stations'
import HalcyonStationHead from '../skins/halcyon/HalcyonStationHead.vue'
import { look } from '../skins/look'
import ConnectionBar from './ConnectionBar.vue'
import ControlView from './ControlView.vue'
import DeviceHeader from './DeviceHeader.vue'
import DiagnosticsView from './DiagnosticsView.vue'
import HistoryView from './HistoryView.vue'
import MetricsTable, { count, metricGroups } from './MetricsTable.vue'
import SettingsView from './SettingsView.vue'
import StationView from './StationView.vue'
import { tr } from '../i18n/tr'

const mode = defineModel<'simple' | 'detail'>('mode', { required: true })
const tab = defineModel<Tab>('tab', { required: true })
/** The page the station was opened from. */
defineProps<{ back: { label: string; href: string } }>()
const { live } = useStation()

// The device's sections, as in the mockups; the detail mode adds the full table and diagnostics.
const TOTAL = count(metricGroups(null, null))
const tabs = computed<{ id: Tab; label: string; lock?: boolean }[]>(() => [
  { id: 'station', label: tr`Огляд` },
  { id: 'control', label: tr`Керування`, lock: true },
  { id: 'settings', label: tr`Налаштування` },
  { id: 'history', label: tr`Історія` },
  ...(mode.value === 'detail'
    ? [
        { id: 'all' as const, label: tr`Усі показники · ${TOTAL}` },
        { id: 'diag' as const, label: tr`Діагностика` },
      ]
    : []),
])
</script>

<template>
  <HalcyonStationHead v-if="look.skin === 'halcyon'" v-model:tab="tab" :mode="mode" :metrics="TOTAL" />
  <template v-else>
    <a class="back" :href="back.href" :aria-label="tr`Назад — ${back.label}`">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>{{ back.label }}
    </a>

    <DeviceHeader v-model:mode="mode" />

    <nav class="tabs" :aria-label="tr`Розділи пристрою`">
      <button v-for="t in tabs" :key="t.id" :aria-current="tab === t.id ? 'page' : undefined" @click="tab = t.id">
        {{ t.label }}
        <svg v-if="t.lock" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" role="img" :aria-label="tr`лише перегляд`"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
      </button>
    </nav>
  </template>

  <ConnectionBar v-if="!live" />

  <div>
    <StationView v-if="tab === 'station'" :mode="mode" />
    <ControlView v-else-if="tab === 'control'" />
    <SettingsView v-else-if="tab === 'settings'" />
    <HistoryView v-else-if="tab === 'history'" />
    <MetricsTable v-else-if="tab === 'all'" />
    <DiagnosticsView v-else />
  </div>
</template>

<style scoped>
/* Close over the header: it belongs to it, not to the menu above. */
.back { display: inline-flex; align-items: center; gap: 6px; align-self: flex-start; min-height: 44px; margin: -8px 0 -16px -4px; padding: 0 4px; color: var(--link); text-decoration: none; font-size: 15px; font-weight: 600; }
/* On a phone in two rows: every tab in sight, none cut at the edge. */
.tabs { display: flex; flex-wrap: wrap; gap: 0 4px; border-bottom: 1px solid var(--line); }
.tabs button { display: inline-flex; align-items: center; gap: 6px; min-height: 48px; padding: 0 16px; border-radius: 0; background: transparent; color: var(--muted); font-size: 15px; font-weight: 400; white-space: nowrap; border-bottom: 2px solid transparent; }
.tabs button[aria-current='page'] { color: var(--text); font-weight: 600; border-bottom-color: var(--info); }
.tabs button:focus-visible { outline-offset: -2px; }
/* Narrower padding below 820 px: all six fit in a row at 768. */
@media (max-width: 820px) { .tabs button { padding: 0 12px; } }
@media (max-width: 600px) {
  .tabs { gap: 0; }
  .tabs button { min-height: 44px; padding: 0 9px; font-size: 14px; }
}
</style>
