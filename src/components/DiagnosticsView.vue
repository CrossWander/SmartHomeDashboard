<script setup lang="ts">
// No props: the "Діагностика" tab — raw registers and the connection log, for when numbers look wrong.
import { useStation } from '../devices/fossibot/station'
import RawRegisters from './RawRegisters.vue'

const { status, settings, rejected, log } = useStation()
</script>

<template>
  <div class="stack">
    <RawRegisters :status="status?.raw ?? null" :settings="settings?.raw ?? null" :rejected="rejected" />
    <section class="card">
      <h2>Журнал підключення</h2>
      <ol v-if="log.length">
        <li v-for="(line, i) in log" :key="i">{{ line }}</li>
      </ol>
      <p v-else class="muted">Порожньо — записи з’являться, коли сайт підключатиметься до станції.</p>
    </section>
  </div>
</template>

<style scoped>
h2 { margin-bottom: 8px; }
ol { margin: 0; padding: 0; list-style: none; font-family: ui-monospace, Consolas, monospace; font-size: 13px; color: var(--text-2); max-height: 420px; overflow: auto; }
li { padding: 2px 0; border-bottom: 1px solid var(--line); overflow-wrap: anywhere; }
p { margin: 0; font-size: 14px; }
</style>
