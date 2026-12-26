<script setup lang="ts">
// The head of a station's page (mockup station-1280.png): what the station runs on, what it is and when it was heard, and
// its sections as pills. No way back: the pills and the rail over every page lead anywhere.
import { computed } from 'vue'
import type { Tab } from '../../components/DevicePage.vue'
import { useStationHead } from '../../components/useStationHead'
import { runwayOf } from '../../devices/core/runway'
import { useStation } from '../../devices/core/stations'
import HalcyonIcon from './HalcyonIcon.vue'
import { num, tr } from '../../i18n/tr'

const props = defineProps<{ mode: 'simple' | 'detail'; metrics: number }>()
const tab = defineModel<Tab>('tab', { required: true })

const { driver, status, live, source, deviceName } = useStation()
const { name, health, ago, updated } = useStationHead()

// As the station's tile on «Огляд»: warm while it runs from its battery, green while it charges.
const kind = computed(() => (status.value && live.value ? { discharging: 'warm', charging: 'green', idle: '' }[runwayOf(status.value, Date.now()).kind] : ''))
const tone = computed(() => (health.value.level === 'ok' && kind.value === 'warm' ? 'battery' : health.value.level))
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
  <header class="sthead">
    <span class="ico" :class="kind"><HalcyonIcon name="station" :size="26" /></span>
    <div class="text">
      <h1>{{ name }}</h1>
      <p class="meta">
        <span class="state" :class="tone"><HalcyonIcon v-if="tone === 'warn'" name="alert" :size="15" /><i v-else aria-hidden="true"></i>{{ health.word }}</span>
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
.sthead { display: flex; align-items: center; gap: 14px; }
.ico { flex: none; display: grid; place-items: center; width: 54px; height: 54px; border-radius: 17px; background: var(--surface-3); color: var(--text-2); }
.warm { background: linear-gradient(140deg, var(--warn-lit), var(--warn-fill)); color: var(--on-warn); }
.green { background: linear-gradient(140deg, var(--ok-lit), var(--ok-fill)); color: var(--on-ok); }
.text { min-width: 0; }
h1 { font-size: 26px; font-weight: 660; line-height: 1.2; overflow-wrap: anywhere; }
p { margin: 2px 0 0; font-size: 13px; }
.meta { display: flex; flex-wrap: wrap; gap: 2px 14px; color: var(--muted); }
.reason { color: var(--text-2); }

.state { --tone: var(--muted); display: inline-flex; align-items: center; gap: 7px; font-weight: 600; color: var(--tone); }
.state i { flex: none; width: 8px; height: 8px; margin: 0 4px; border-radius: 50%; background: var(--fill, currentColor); box-shadow: 0 0 0 4px color-mix(in srgb, var(--fill, currentColor) 20%, transparent); }
.ok, .charging { --tone: var(--ok); --fill: var(--ok-fill); }
.battery, .warn { --tone: var(--warn); --fill: var(--warn-fill); }
.offline { --tone: var(--err); --fill: var(--err-fill); }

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
