<script setup lang="ts">
// «Дуги»: the charge ring with an arc on each side — what comes in on the left, what goes out on the right.
import { computed } from 'vue'
import { arcPath, type Flow } from '../devices/fossibot/flow'
import { tr } from '../i18n/tr'

const props = defineProps<{ flow: Flow }>()
const CIRC = 2 * Math.PI * 90
const dash = computed(() => `${((props.flow.soc / 100) * CIRC).toFixed(1)} ${CIRC.toFixed(1)}`)
const ringColor = computed(() => (props.flow.soc <= 20 ? 'var(--err-fill)' : 'var(--ok-fill)'))
const inArc = computed(() => arcPath(props.flow.inW, 'in'))
const outArc = computed(() => arcPath(props.flow.outW, 'out'))
</script>

<template>
  <div class="arcs">
    <div class="side">
      <span class="k">{{ tr`Вхід` }}</span>
      <b class="big" :class="{ in: flow.inW > 0 }">{{ flow.inW }} W</b>
      <span v-for="(p, i) in [flow.grid, flow.solar]" :key="i" :class="{ live: p.live }">{{ p.label }} — {{ p.text }}</span>
    </div>
    <svg viewBox="0 0 300 300" role="img" :aria-label="tr`Заряд ${flow.soc} %; вхід ${flow.inW} W; вихід ${flow.outW} W`">
      <circle cx="150" cy="150" r="116" stroke="var(--raised)" stroke-width="8" fill="none" />
      <path v-if="inArc" :d="inArc" stroke="var(--info-fill)" stroke-width="8" stroke-linecap="round" fill="none" />
      <path v-if="outArc" :d="outArc" stroke="var(--warn-fill)" stroke-width="8" stroke-linecap="round" fill="none" />
      <circle cx="150" cy="150" r="90" stroke="var(--line)" stroke-width="14" fill="none" />
      <circle cx="150" cy="150" r="90" :stroke="ringColor" stroke-width="14" fill="none" stroke-linecap="round" :stroke-dasharray="dash" transform="rotate(-90 150 150)" />
      <text x="150" y="156" text-anchor="middle" class="pct">{{ flow.soc }} %</text>
      <text x="150" y="184" text-anchor="middle" class="kwh">{{ flow.kwh }} kWh</text>
    </svg>
    <div class="side right">
      <span class="k">{{ tr`Вихід` }}</span>
      <b class="big" :class="{ out: flow.outW > 0 }">{{ flow.outW }} W</b>
      <span v-for="(o, i) in flow.outputs" :key="i" :class="{ live: o.live }">{{ o.short }} — {{ o.text }}</span>
    </div>
  </div>
</template>

<style scoped>
.arcs { display: flex; align-items: center; justify-content: center; gap: 16px; }
svg { flex: none; width: 270px; height: 270px; }
.side { flex: 0 1 150px; min-width: 0; display: flex; flex-direction: column; gap: 4px; font-size: 13px; color: var(--muted); }
.side.right { align-items: flex-end; text-align: right; }
.side .live { color: var(--text-2); }
.k { color: var(--muted); }
.big { font: 800 26px var(--display); color: var(--muted); }
.big.in { color: var(--info); }
.big.out { color: var(--warn); }
.pct { font: 800 46px var(--display); fill: var(--text); }
.kwh { font-size: 14px; fill: var(--muted); }
@container (max-width: 522px) {
  .arcs { flex-wrap: wrap; }
  svg { order: -1; width: 100%; max-width: 260px; height: auto; }
  .side { flex: 1 1 40%; }
}
</style>
