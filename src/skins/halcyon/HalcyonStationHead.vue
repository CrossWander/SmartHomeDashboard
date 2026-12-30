<script setup lang="ts">
// The head of a station's page (mockup station-1280.png): what the station runs on, what it is and when it was heard, and
// its sections as pills. No way back: the pills and the rail over every page lead anywhere.
import { computed } from 'vue'
import type { Tab } from '../../components/DevicePage.vue'
import { useStationHead } from '../../components/useStationHead'
import { useStation } from '../../devices/core/stations'
import { num, tr } from '../../i18n/tr'

const props = defineProps<{ mode: 'simple' | 'detail'; metrics: number }>()
const tab = defineModel<Tab>('tab', { required: true })

const { driver, status, source, deviceName } = useStation()
const { name, health, ago, updated } = useStationHead()

/** The charge on the ring; null off line: what there was then is not what there is. */
const soc = computed(() => (['idle', 'offline'].includes(health.value.level) ? null : (status.value?.soc ?? null)))
const what = computed(() =>
  [
    name.value !== driver.model && driver.model,
    `${num(driver.capacityWh / 1000, 2)} kWh`,
    [source.value !== 'cloud' && 'Bluetooth', props.mode === 'detail' && deviceName.value].filter(Boolean).join(' '),
    tr`лише читання`,
  ]
    .filter(Boolean)
    .join(' · '),
)
const when = computed(() => (ago.value !== null && ago.value <= 10 ? tr`оновлено щойно` : updated.value))

const tabs = computed<{ id: Tab; label: string }[]>(() => [
  { id: 'station', label: tr`Огляд` },
  { id: 'history', label: tr`Історія` },
  { id: 'settings', label: tr`Налаштування` },
  ...(props.mode === 'detail'
    ? [
        { id: 'all' as const, label: tr`Показники · ${props.metrics}` },
        { id: 'diag' as const, label: tr`Діагностика` },
      ]
    : []),
  { id: 'control', label: tr`Керування` },
])
</script>

<template>
  <header class="sthead" :data-level="health.level">
    <!-- The arc's round ends add 4 % to it: it closes only when the station is full. -->
    <svg class="ring" width="68" height="68" viewBox="0 0 68 68" v-bind="soc === null ? { 'aria-hidden': true } : { role: 'img', 'aria-label': tr`Заряд ${Math.round(soc)} %` }">
      <circle class="rim" cx="34" cy="34" r="29.5" pathLength="100" />
      <circle v-if="soc !== null" class="arc" cx="34" cy="34" r="29.5" pathLength="100" :stroke-dasharray="`${soc >= 100 ? 100 : +(soc * 0.96).toFixed(1)} 100`" />
      <g class="unit" transform="translate(16.4 16) scale(.55)">
        <path d="M20 15V9.5q0-4 4-4h16q4 0 4 4V15" fill="none" stroke="currentColor" stroke-width="5.5" /><rect x="5" y="13" width="54" height="46" rx="9" fill="currentColor" />
        <rect v-if="soc === null" class="cut" x="20" y="33.5" width="24" height="5" rx="2.5" />
        <path v-else-if="health.level === 'warn'" class="cut" d="M28.5 21h7l-1.2 17h-4.6ZM32 41.7a3.8 3.8 0 1 0 .01 0Z" />
        <path v-else class="cut bolt" d="M35 19 20 39h9.5l-2.5 14 16-20H33.5Z" />
      </g>
    </svg>
    <div class="text">
      <h1>{{ name }}</h1>
      <p class="meta">
        <span class="state"><i aria-hidden="true"></i>{{ health.word }}</span>
        <span>{{ what }}</span>
        <span v-if="when">{{ when }}</span>
      </p>
      <p v-if="health.reason" class="reason">{{ health.reason }}</p>
    </div>
  </header>

  <nav class="subtabs" :aria-label="tr`Розділи пристрою`">
    <button v-for="t in tabs" :key="t.id" type="button" :aria-current="tab === t.id ? 'page' : undefined" @click="tab = t.id">
      {{ t.label }}
      <svg v-if="t.id === 'control'" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" role="img" :aria-label="tr`лише перегляд`"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
    </button>
  </nav>
</template>

<style scoped>
/* One colour of the state, on the ring and on the dot: blue as the water the station floats on, on «Огляд». */
.sthead { --c: var(--water); display: flex; align-items: center; gap: 14px; }
.sthead[data-level='charging'] { --c: var(--ok-fill); }
.sthead[data-level='warn'] { --c: var(--warn-fill); }
.sthead[data-level='offline'] { --c: var(--err-fill); }
.sthead[data-level='idle'] { --c: var(--muted-2); }

.ring { flex: none; border-radius: 50%; background: var(--surface-solid); color: var(--text); }
.rim, .arc { fill: none; stroke: color-mix(in srgb, var(--text) 14%, var(--surface-solid)); stroke-width: 7.5; }
.arc { stroke: var(--c); stroke-linecap: round; transform: rotate(-90deg); transform-origin: 50% 50%; transition: stroke-dasharray 0.5s; }
.cut { fill: var(--surface-solid); }
:is([data-level='offline'], [data-level='idle']) .rim { stroke: color-mix(in srgb, var(--c) 45%, var(--surface-solid)); stroke-dasharray: 1.7 4.55; stroke-linecap: round; }
:is([data-level='offline'], [data-level='idle']) .unit { color: var(--muted-2); }
@media (prefers-reduced-motion: no-preference) { [data-level='charging'] .bolt { animation: pulse 1.8s ease-in-out infinite; } }
@keyframes pulse { 50% { opacity: 0.45; } }

.text { min-width: 0; }
h1 { font-size: 26px; font-weight: 660; line-height: 1.2; overflow-wrap: anywhere; }
p { margin: 2px 0 0; font-size: 13px; }
.meta { display: flex; flex-wrap: wrap; gap: 2px 14px; color: var(--muted); }
.reason { color: var(--text-2); }

.state { display: inline-flex; align-items: center; gap: 7px; font-weight: 600; color: var(--text); }
.state i { flex: none; width: 8px; height: 8px; margin: 0 4px; border-radius: 50%; background: var(--c); box-shadow: 0 0 0 4px color-mix(in srgb, var(--c) 24%, transparent); }

/* Whole at any width: what has no room in the row goes to the next one. */
.subtabs { align-self: flex-start; display: flex; flex-wrap: wrap; gap: 2px; max-width: 100%; padding: 4px; border-radius: 24px; background: var(--surface-3); }
.subtabs button { display: inline-flex; align-items: center; gap: 5px; min-height: 38px; padding: 0 14px; border-radius: 19px; background: transparent; color: var(--text-2); font-size: 14px; font-weight: 560; }
.subtabs button:hover { color: var(--text); }
.subtabs button[aria-current='page'] { background: var(--accent); color: var(--ink); }

@media (max-width: 600px) {
  h1 { font-size: 22px; }
  .subtabs { border-radius: 26px; }
  .subtabs button { min-height: 44px; padding: 0 10px; border-radius: 22px; } /* all six in two rows at 390 px */
}
</style>
