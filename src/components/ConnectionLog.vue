<script setup lang="ts">
import { useStation } from '../devices/core/stations'
import { tr } from '../i18n/tr'

defineProps<{ open?: boolean }>()
const { log } = useStation()
</script>

<template>
  <details v-if="log.length" class="log" :open="open">
    <summary>{{ tr`Журнал підключення` }}</summary>
    <ol>
      <li v-for="(line, i) in log" :key="i">{{ line }}</li>
    </ol>
  </details>
</template>

<style scoped>
.log { margin-top: 12px; font-size: 13px; }
summary { cursor: pointer; font-weight: 600; min-height: 32px; }
ol { margin: 8px 0 0; padding-left: 0; list-style: none; font-family: ui-monospace, Consolas, monospace; color: var(--text-2); max-height: 260px; overflow: auto; }
li { padding: 2px 0; border-bottom: 1px solid var(--line); overflow-wrap: anywhere; }
</style>
