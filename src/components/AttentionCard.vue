<script setup lang="ts">
// «Потребує уваги» on Огляд: what of all the stations wants a look. Nothing to say — nothing drawn.
import { computed } from 'vue'
import { homeOverview, useStationInputs } from '../devices/core/overview'
import { useStations } from '../devices/core/stations'
import { tr } from '../i18n/tr'

const { select } = useStations()
const inputs = useStationInputs()
const attention = computed(() => homeOverview(inputs.value.map((x) => x.input)).attention)
</script>

<template>
  <section v-if="attention.length" class="block" aria-labelledby="att-h">
    <h2 id="att-h">{{ tr`Потребує уваги · ${attention.length}` }}</h2>
    <div class="list">
      <div v-for="(a, i) in attention" :key="i" class="att">
        <span class="mark" :class="a.tone" aria-hidden="true">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path :d="a.tone === 'err' ? 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M9 9l6 6M15 9l-6 6' : 'M12 3l10 18H2zM12 10v5M12 18v.5'" />
          </svg>
        </span>
        <div class="what">
          <div class="t">{{ a.title }}</div>
          <div class="d">{{ a.text }}</div>
        </div>
        <a class="secondary" href="#station" @click="select(inputs[a.at].st)">{{ tr`Відкрити` }}</a>
      </div>
    </div>
  </section>
</template>

<style scoped>
.block { display: flex; flex-direction: column; gap: 12px; }
.list { display: flex; flex-direction: column; border-radius: 16px; overflow: hidden; border: 1px solid var(--line); background: var(--surface); }
.att { display: flex; flex-wrap: wrap; align-items: center; gap: 14px 16px; padding: 16px 18px; border-bottom: 1px solid var(--line); }
.att:last-child { border-bottom: 0; }
.mark { flex: none; display: flex; }
.mark.warn { color: var(--warn); }
.mark.err { color: var(--err); }
.att .what { flex: 1 1 420px; min-width: 0; }
.t { font-weight: 600; font-size: 15px; }
.d { font-size: 14px; color: var(--text-2); line-height: 1.45; }
</style>
