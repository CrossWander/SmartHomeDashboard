<script setup lang="ts">
// «Налаштування станції» of the detailed station page: what the station is set to, read only.
import { useStation } from '../devices/core/stations'
import StationSettingsList from './StationSettingsList.vue'
import { tr } from '../i18n/tr'

const { settings } = useStation()
</script>

<template>
  <section class="card side-card" aria-labelledby="set-h">
    <div class="side-head">
      <h2 id="set-h">{{ tr`Налаштування станції` }}</h2>
      <span class="chip"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>{{ tr`читання` }}</span>
    </div>
    <StationSettingsList :settings="settings" />
  </section>
</template>

<style scoped>
.side-card { padding: 18px 20px; }
.side-head { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; margin-bottom: 8px; }
.chip { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; color: var(--muted); }
</style>
