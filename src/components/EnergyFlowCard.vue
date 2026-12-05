<script setup lang="ts">
// "Потоки енергії": where power comes from and where it goes, drawn the way chosen in the station's settings.
import { computed } from 'vue'
import { flowOf } from '../devices/fossibot/flow'
import type { Status } from '../devices/fossibot/protocol'
import FlowArcs from './FlowArcs.vue'
import FlowRing from './FlowRing.vue'
import FlowStrip from './FlowStrip.vue'
import { flowView } from './flowView'

// stale: the numbers are old (no link) — the card dims and nothing runs.
const props = defineProps<{ status: Status; stale?: boolean }>()
const flow = computed(() => flowOf(props.status))

const state = computed(() => {
  const f = flow.value
  if (props.stale) return { text: 'Немає зв’язку', tone: 'muted' }
  if (f.net < -4) return { text: 'Від батареї', tone: 'warn' }
  if (f.net > 4) return { text: 'Заряджається', tone: 'info' }
  return f.grid.on ? { text: 'Від мережі', tone: 'ok' } : { text: 'Без навантаження', tone: 'muted' }
})
const battery = computed(() => {
  const n = flow.value.net
  return n < -4 ? `Батарея віддає ${-n} W` : n > 4 ? `Батарея отримує ${n} W` : 'Батарея не заряджається й не розряджається'
})
</script>

<template>
  <section class="card stack flows" :class="{ faded: stale }" aria-labelledby="flows-h">
    <div class="head">
      <h2 id="flows-h">Потоки енергії</h2>
      <span class="state" :class="state.tone">{{ state.text }}</span>
    </div>
    <FlowStrip v-if="flowView === 'strip'" :flow="flow" :still="stale" />
    <FlowArcs v-else-if="flowView === 'arcs'" :flow="flow" />
    <FlowRing v-else :flow="flow" :still="stale" />
    <p class="foot">{{ battery }}</p>
  </section>
</template>

<style scoped>
.head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.state { font-size: 13px; font-weight: 600; }
.state.warn { color: var(--warn); }
.state.info { color: var(--info); }
.state.ok { color: var(--ok); }
.state.muted { color: var(--muted); }
.foot { margin: 0; font-size: 15px; color: var(--text-2); }
.faded > :not(.head) { opacity: 0.55; }
</style>
