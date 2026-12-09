<script lang="ts">
export const DEVICE_TABS = ['station', 'control', 'settings', 'history', 'all', 'diag'] as const
export type Tab = (typeof DEVICE_TABS)[number]
/** Tabs of the detailed mode only. */
export const DETAIL_ONLY: readonly Tab[] = ['all', 'diag']
</script>

<script setup lang="ts">
// The station's page (mockups 2 and 3), under the top menu: the way back, header, device tabs.
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useStation } from '../devices/core/stations'
import ConnectionBar from './ConnectionBar.vue'
import ControlView from './ControlView.vue'
import DeviceHeader from './DeviceHeader.vue'
import DiagnosticsView from './DiagnosticsView.vue'
import HistoryView from './HistoryView.vue'
import MetricsTable, { count, metricGroups } from './MetricsTable.vue'
import SettingsView from './SettingsView.vue'
import StationView from './StationView.vue'

const mode = defineModel<'simple' | 'detail'>('mode', { required: true })
const tab = defineModel<Tab>('tab', { required: true })
/** The page the station was opened from. */
defineProps<{ back: { label: string; href: string } }>()
const { state } = useStation()

// The device's sections, as in the mockups; the detail mode adds the full table and diagnostics.
const TOTAL = count(metricGroups(null, null))
const tabs = computed<{ id: Tab; label: string; lock?: boolean }[]>(() => [
  { id: 'station', label: 'Огляд' },
  { id: 'control', label: 'Керування', lock: true },
  { id: 'settings', label: 'Налаштування' },
  { id: 'history', label: 'Історія' },
  ...(mode.value === 'detail'
    ? [
        { id: 'all' as const, label: `Усі показники · ${TOTAL}` },
        { id: 'diag' as const, label: 'Діагностика' },
      ]
    : []),
])

// On a phone the tab strip scrolls: keep the open tab in view, also when it comes from the URL.
// Only the strip scrolls: scrollIntoView would move the page too, undoing the scroll the browser restores on reload.
const strip = ref<HTMLElement>()
const showTab = () =>
  nextTick(() => {
    const n = strip.value
    const a = n?.querySelector<HTMLElement>('[aria-current="page"]')
    if (!n || !a) return
    const l = a.getBoundingClientRect().left - n.getBoundingClientRect().left + n.scrollLeft
    n.scrollLeft = Math.min(Math.max(n.scrollLeft, l + a.offsetWidth - n.clientWidth), l)
  })
// Again once the fonts are in: they change the tab widths.
onMounted(() => document.fonts.ready.then(showTab))
watch([tab, mode], showTab)
</script>

<template>
  <a class="back" :href="back.href" :aria-label="`Назад — ${back.label}`">
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>{{ back.label }}
  </a>

  <DeviceHeader v-model:mode="mode" />

  <nav ref="strip" class="tabs" aria-label="Розділи пристрою">
    <button v-for="t in tabs" :key="t.id" :aria-current="tab === t.id ? 'page' : undefined" @click="tab = t.id">
      {{ t.label }}
      <svg v-if="t.lock" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="лише перегляд"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
    </button>
  </nav>

  <ConnectionBar v-if="state !== 'connected'" />

  <main>
    <StationView v-if="tab === 'station'" :mode="mode" />
    <ControlView v-else-if="tab === 'control'" />
    <SettingsView v-else-if="tab === 'settings'" />
    <HistoryView v-else-if="tab === 'history'" />
    <MetricsTable v-else-if="tab === 'all'" />
    <DiagnosticsView v-else />
  </main>
</template>

<style scoped>
/* Close over the header: it belongs to it, not to the menu above. */
.back { display: inline-flex; align-items: center; gap: 6px; align-self: flex-start; min-height: 44px; margin: -8px 0 -16px -4px; padding: 0 4px; color: var(--link); text-decoration: none; font-size: 15px; font-weight: 600; }
.tabs { display: flex; gap: 4px; border-bottom: 1px solid var(--line); overflow-x: auto; }
/* No scrollbar under the tabs: the next tab peeks out, and the open one is scrolled into view. */
.tabs { scrollbar-width: none; }
.tabs button { display: inline-flex; align-items: center; gap: 6px; min-height: 48px; padding: 0 16px; border-radius: 0; background: transparent; color: var(--muted); font-size: 15px; font-weight: 400; white-space: nowrap; border-bottom: 2px solid transparent; }
.tabs button[aria-current='page'] { color: var(--text); font-weight: 600; border-bottom-color: var(--info); }
/* The strip clips the usual outside ring: draw it inside. */
.tabs button:focus-visible { outline-offset: -2px; }
/* Narrower padding below 820 px: all six fit at 768, and on a phone the next tab peeks out as a hint to scroll. */
@media (max-width: 820px) { .tabs button { padding: 0 12px; } }
</style>
