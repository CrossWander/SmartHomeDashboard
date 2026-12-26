<script setup lang="ts">
// «Стрічка»: sources → the station's ring → what the house takes, in one row; on a phone in three.
import { computed } from 'vue'
import type { Flow } from '../devices/fossibot/flow'
import { tr } from '../i18n/tr'

const props = defineProps<{ flow: Flow; still?: boolean }>()
const CIRC = 2 * Math.PI * 44
const dash = computed(() => `${((props.flow.soc / 100) * CIRC).toFixed(1)} ${CIRC.toFixed(1)}`)
const ringColor = computed(() => (props.flow.soc <= 20 ? 'var(--err-fill)' : 'var(--ok-fill)'))
const gaining = computed(() => props.flow.net > 4)
</script>

<template>
  <div class="strip" :class="{ still }">
    <div class="src">
      <div v-for="(p, i) in [flow.grid, flow.solar]" :key="i" class="chip" :class="{ live: p.live }">
        <svg v-if="p === flow.grid" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M8 3v5M16 3v5M5 8h14v4a7 7 0 0 1-14 0zM12 19v3" /></svg>
        <svg v-else width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5" /></svg>
        <span class="grow">{{ p.label }}</span><b>{{ p.text }}</b>
      </div>
    </div>
    <div class="arrow in" :class="{ on: flow.inW > 0 }">
      <span>{{ gaining ? tr`+${flow.net} W у батарею` : `${flow.inW} W` }}</span>
      <div class="dash"></div>
    </div>
    <div class="station">
      <svg width="112" height="112" viewBox="0 0 112 112" role="img" :aria-label="tr`Заряд ${flow.soc} %`">
        <circle cx="56" cy="56" r="44" stroke="var(--line)" stroke-width="10" fill="none" />
        <circle cx="56" cy="56" r="44" :stroke="ringColor" stroke-width="10" fill="none" stroke-linecap="round" :stroke-dasharray="dash" transform="rotate(-90 56 56)" />
        <text x="56" y="62" text-anchor="middle" class="pct">{{ flow.soc }} %</text>
      </svg>
      <span class="kwh">{{ flow.kwh }} kWh</span>
    </div>
    <div class="arrow out" :class="{ on: flow.outW > 0 }">
      <span>{{ flow.outW }} W</span>
      <div class="dash"></div>
    </div>
    <div class="home">
      <div><span class="k">{{ tr`Дім бере` }}</span> <b class="big">{{ flow.outW }} W</b></div>
      <div class="chips">
        <span v-for="(o, i) in flow.outputs" :key="i" :class="{ live: o.live }">{{ o.short }} <b>{{ o.text }}</b></span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.strip { display: grid; grid-template-columns: 200px minmax(60px, 1fr) 150px minmax(60px, 1fr) minmax(0, 300px); grid-template-areas: 'src in station out home'; align-items: center; gap: 18px; }
.src { grid-area: src; display: flex; flex-direction: column; gap: 8px; }
.chip { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 10px; background: var(--raised); border: 1px solid transparent; font-size: 14px; color: var(--muted); }
.chip b { font-weight: 500; white-space: nowrap; }
.chip svg { flex: none; }
.chip.live { color: var(--text); border-color: var(--glow-info, #6AA8FF55); }
.chip.live svg, .chip.live b { color: var(--info); font-weight: 700; }
.grow { flex: 1; }
.arrow { display: flex; flex-direction: column; align-items: center; gap: 6px; color: var(--idle); }
.arrow.in { grid-area: in; }
.arrow.out { grid-area: out; }
.arrow span { font-size: 13px; color: var(--muted); }
.arrow.in.on { color: var(--info); }
.arrow.out.on { color: var(--warn); }
.arrow.in.on .dash { color: var(--info-fill); }
.arrow.out.on .dash { color: var(--warn-fill); }
.arrow.on span { color: inherit; font-weight: 700; }
.dash { width: 100%; height: 3px; border-radius: 2px; background: currentColor; }
.arrow.on .dash { background: repeating-linear-gradient(90deg, currentColor 0 8px, transparent 8px 15px); background-size: 15px 3px; animation: dash 0.9s linear infinite; }
.still .arrow.on .dash { animation: none; }
@keyframes dash { to { background-position: 15px 0; } }
@media (prefers-reduced-motion: reduce) { .arrow.on .dash { animation: none; } }
.station { grid-area: station; display: flex; flex-direction: column; align-items: center; gap: 2px; }
.pct { font: 800 24px var(--display); fill: var(--text); }
.kwh { font-size: 13px; color: var(--muted); }
.home { grid-area: home; display: flex; flex-direction: column; gap: 8px; }
.k { font-size: 14px; color: var(--muted); }
.big { font: 800 30px var(--display); color: var(--warn); }
.chips { display: flex; flex-wrap: wrap; gap: 6px; font-size: 13px; }
.chips span { padding: 6px 10px; border-radius: 8px; background: var(--raised); color: var(--muted); }
.chips span.live { color: var(--text-2); }
.chips span.live b { color: var(--warn); }
.chips b { font-weight: 600; }
@container (max-width: 666px) {
  .strip { grid-template-columns: minmax(36px, 1fr) 130px minmax(36px, 1fr); grid-template-areas: 'src src src' 'in station out' 'home home home'; gap: 12px; }
  /* Side by side while they fit; on a narrow phone one under the other, never cut off. */
  .src { flex-direction: row; flex-wrap: wrap; }
  .src .chip { flex: 1 1 auto; gap: 6px; padding: 10px; }
}
</style>
