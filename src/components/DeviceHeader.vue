<script setup lang="ts">
// Reads the app-wide station; mode: the level of detail, switched in the top menu.
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { healthOf, type Health } from '../devices/core/health'
import { useStationName } from '../devices/core/name'
import { returnMoment } from '../devices/core/powerReturn'
import { clock } from '../devices/core/runway'
import { useStation } from '../devices/core/stations'

const mode = defineModel<'simple' | 'detail'>('mode', { required: true })
const { driver, state, deviceName, status, settings, lastUpdate, source, live } = useStation()
const name = useStationName(deviceName, driver.model)

// Ticks so that "оновлено N с тому" and "Дані N хв тому" keep counting.
const now = ref(Date.now())
let tick = 0
onMounted(() => (tick = window.setInterval(() => (now.value = Date.now()), 1000)))
onUnmounted(() => clearInterval(tick))

// Live from the cloud reads as connected (another device of the account holds the station's Bluetooth).
const shown = computed(() => (live.value ? 'connected' : state.value))
const health = computed(() => healthOf(shown.value, status.value, settings.value, now.value, lastUpdate.value, returnMoment(now.value)))
const updated = computed(() => {
  if (!live.value || lastUpdate.value === null) return ''
  if (source.value === 'cloud') return `з хмари · оновлено о ${clock(new Date(lastUpdate.value))}`
  const s = Math.max(0, Math.round((now.value - lastUpdate.value) / 1000))
  return `оновлено ${s < 60 ? `${s} с` : `${Math.floor(s / 60)} хв`} тому`
})

const CIRCLE = 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0'
const ICON: Record<Health['level'], string> = {
  ok: `${CIRCLE}M8 12.5l2.5 2.5L16 9.5`,
  charging: 'M13 3L5 14h6l-1 7 8-11h-6z',
  warn: 'M12 3l10 18H2zM12 10v5M12 18v.5',
  offline: `${CIRCLE}M9 9l6 6M15 9l-6 6`,
  idle: `${CIRCLE}M8 12h8`,
}
</script>

<template>
  <header class="device">
    <div class="who">
      <span class="tile" aria-hidden="true">
        <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="8" width="18" height="12" rx="3" /><path d="M8 8V5h8v3" /><path d="M12.5 11l-2 4h3l-2 3" /></svg>
      </span>
      <div class="text">
        <h1>{{ name }}</h1>
        <div class="sub">
          <span>{{ mode === 'detail' ? 'F2400 · 2,05 kWh · Bluetooth, лише читання' : 'Портативна станція F2400' }}</span>
          <span class="badge" :class="health.level">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="ICON[health.level]" /></svg>{{ health.word }}
          </span>
          <span v-if="source === 'cloud' && updated">{{ updated }}</span>
          <span v-else-if="mode === 'detail' && deviceName" class="mono">bluetooth: {{ deviceName }}</span>
          <span v-else-if="updated">{{ updated }}</span>
        </div>
        <div v-if="health.reason" class="reason">{{ health.reason }}</div>
      </div>
    </div>
  </header>
</template>

<style scoped>
.device { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 16px; }
.who { display: flex; align-items: center; gap: 16px; min-width: 0; }
.tile { width: 60px; height: 60px; border-radius: 18px; background: var(--raised); color: var(--text-2); display: flex; align-items: center; justify-content: center; flex: none; }
.text { min-width: 0; }
h1 { overflow-wrap: anywhere; }
.sub { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; margin-top: 6px; font-size: 14px; color: var(--muted); }
.badge { display: inline-flex; align-items: center; gap: 6px; font-weight: 600; }
.mono { font-family: ui-monospace, Consolas, monospace; font-size: 13px; }
.reason { margin-top: 4px; font-size: 14px; color: var(--text-2); }
.ok { color: var(--ok); }
.charging { color: var(--info); }
.warn { color: var(--warn); }
.offline { color: var(--err); }
.idle { color: var(--muted); }
</style>
