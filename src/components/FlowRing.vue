<script setup lang="ts">
// «Кільце»: sources on the left, the charge ring in the middle, the outputs on the right; on a phone top to bottom.
import { computed } from 'vue'
import type { Flow, FlowPart } from '../devices/fossibot/flow'

const props = defineProps<{ flow: Flow; still?: boolean }>()

const IN = 'var(--info-fill)'
const OUT = 'var(--warn-fill)'
const IDLE = 'var(--idle)'
const ICON = '#6B7280'
const CIRC = 2 * Math.PI * 62
const dash = computed(() => `${((props.flow.soc / 100) * CIRC).toFixed(1)} ${CIRC.toFixed(1)}`)
const ringColor = computed(() => (props.flow.soc <= 20 ? 'var(--err-fill)' : 'var(--ok-fill)'))
const line = (p: FlowPart, color: string) => ({ class: ['flow', { live: p.live }], stroke: p.live ? color : IDLE, 'stroke-width': p.live ? 2.5 : 2 })
const inText = (p: FlowPart) => (p.live ? 'var(--info)' : p.on ? 'var(--text-2)' : 'var(--muted)')
const outText = (p: FlowPart) => (p.live ? 'var(--warn)' : 'var(--muted)')

// Where each output sits: right column on a wide screen, bottom row on a phone.
const WIDE = [
  { y: 60, d: 'M344 138 C385 120 395 60 426 60' },
  { y: 150, d: 'M344 150 L426 150' },
  { y: 240, d: 'M344 162 C385 180 395 240 426 240' },
]
const TALL = [
  { x: 56, d: 'M150 230 C140 262 56 258 56 290' },
  { x: 162, d: 'M162 234 L162 290' },
  { x: 268, d: 'M174 230 C184 262 268 258 268 290' },
]
const outs = computed(() => props.flow.outputs.map((o, i) => ({ o, w: WIDE[i], t: TALL[i] })))
const label = computed(
  () =>
    `Мережа: ${props.flow.grid.text}; сонце: ${props.flow.solar.text}; заряд ${props.flow.soc} %; ` +
    props.flow.outputs.map((o) => `${o.label}: ${o.text}`).join('; '),
)
</script>

<template>
  <div class="ring" :class="{ still }">
    <svg class="wide" viewBox="0 0 600 300" role="img" :aria-label="label">
      <path v-bind="line(flow.grid, IN)" d="M86 80 C150 80 175 125 216 138" fill="none" />
      <path v-bind="line(flow.solar, IN)" d="M86 220 C150 220 175 175 216 162" fill="none" />
      <path v-for="x in outs" :key="x.w.y" v-bind="line(x.o, OUT)" :d="x.w.d" fill="none" />

      <circle cx="60" cy="80" r="26" fill="var(--raised)" :stroke="flow.grid.live ? 'var(--glow-info, #6AA8FF66)' : 'var(--line)'" />
      <path d="M54 68v7M66 68v7M51 75h18v4a9 9 0 0 1-18 0zM60 88v5" :stroke="flow.grid.on ? IN : ICON" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round" />
      <text x="60" y="126" text-anchor="middle" class="k">{{ flow.grid.label }}</text>
      <text x="60" y="144" text-anchor="middle" class="v" :fill="inText(flow.grid)">{{ flow.grid.text }}</text>
      <circle cx="60" cy="220" r="26" fill="var(--raised)" :stroke="flow.solar.live ? 'var(--glow-info, #6AA8FF66)' : 'var(--line)'" />
      <circle cx="60" cy="220" r="6" :stroke="flow.solar.on ? IN : ICON" stroke-width="2" fill="none" />
      <path d="M60 205v4M60 231v4M45 220h4M71 220h4M49 209l3 3M68 228l3 3M49 231l3-3M68 212l3-3" :stroke="flow.solar.on ? IN : ICON" stroke-width="2" stroke-linecap="round" />
      <text x="60" y="266" text-anchor="middle" class="k">{{ flow.solar.label }}</text>
      <text x="60" y="284" text-anchor="middle" class="v" :fill="inText(flow.solar)">{{ flow.solar.text }}</text>

      <circle cx="280" cy="150" r="62" stroke="var(--line)" stroke-width="12" fill="none" />
      <circle cx="280" cy="150" r="62" :stroke="ringColor" stroke-width="12" fill="none" stroke-linecap="round" :stroke-dasharray="dash" transform="rotate(-90 280 150)" />
      <text x="280" y="156" text-anchor="middle" class="pct">{{ flow.soc }} %</text>
      <text x="280" y="180" text-anchor="middle" class="v" fill="var(--muted)">{{ flow.kwh }} kWh</text>

      <g v-for="x in outs" :key="x.o.label">
        <circle cx="448" :cy="x.w.y" r="22" fill="var(--raised)" :stroke="x.o.live ? 'var(--glow-warn, #F2B84B66)' : 'var(--line)'" />
        <text x="480" :y="x.w.y - 4" class="k">{{ x.o.label }}</text>
        <text x="480" :y="x.w.y + 15" class="v" :fill="outText(x.o)" :font-weight="x.o.live ? 700 : 400">{{ x.o.text }}</text>
      </g>
      <circle cx="442" cy="60" r="2.5" :fill="flow.outputs[0].on ? OUT : ICON" /><circle cx="454" cy="60" r="2.5" :fill="flow.outputs[0].on ? OUT : ICON" />
      <rect x="440" y="145" width="16" height="10" rx="2" :stroke="flow.outputs[1].on ? OUT : ICON" stroke-width="2" fill="none" />
      <text x="448" y="244" text-anchor="middle" class="tag" :fill="flow.outputs[2].on ? 'var(--warn)' : ICON">12V</text>
    </svg>

    <svg class="tall" viewBox="0 0 324 360" role="img" :aria-label="label">
      <path v-bind="line(flow.grid, IN)" d="M82 62 C82 92 140 94 150 110" fill="none" />
      <path v-bind="line(flow.solar, IN)" d="M242 62 C242 92 184 94 174 110" fill="none" />
      <path v-for="x in outs" :key="x.t.x" v-bind="line(x.o, OUT)" :d="x.t.d" fill="none" />
      <rect x="12" y="10" width="140" height="52" rx="12" fill="var(--raised)" :stroke="flow.grid.live ? 'var(--glow-info, #6AA8FF66)' : 'none'" />
      <text x="82" y="32" text-anchor="middle" class="k">{{ flow.grid.label }}</text>
      <text x="82" y="50" text-anchor="middle" class="v" :fill="inText(flow.grid)">{{ flow.grid.text }}</text>
      <rect x="172" y="10" width="140" height="52" rx="12" fill="var(--raised)" :stroke="flow.solar.live ? 'var(--glow-info, #6AA8FF66)' : 'none'" />
      <text x="242" y="32" text-anchor="middle" class="k">{{ flow.solar.label }}</text>
      <text x="242" y="50" text-anchor="middle" class="v" :fill="inText(flow.solar)">{{ flow.solar.text }}</text>
      <circle cx="162" cy="170" r="62" stroke="var(--line)" stroke-width="12" fill="none" />
      <circle cx="162" cy="170" r="62" :stroke="ringColor" stroke-width="12" fill="none" stroke-linecap="round" :stroke-dasharray="dash" transform="rotate(-90 162 170)" />
      <text x="162" y="176" text-anchor="middle" class="pct">{{ flow.soc }} %</text>
      <text x="162" y="198" text-anchor="middle" class="v" fill="var(--muted)">{{ flow.kwh }} kWh</text>
      <g v-for="x in outs" :key="x.o.short">
        <rect :x="x.t.x - 50" y="290" width="100" height="58" rx="12" fill="var(--raised)" :stroke="x.o.live ? 'var(--glow-warn, #F2B84B55)' : 'none'" />
        <text :x="x.t.x" y="313" text-anchor="middle" class="k">{{ x.o.short }}</text>
        <text :x="x.t.x" y="335" text-anchor="middle" class="v" :fill="outText(x.o)" :font-weight="x.o.live ? 700 : 400">{{ x.o.text }}</text>
      </g>
    </svg>
  </div>
</template>

<style scoped>
svg { display: block; width: 100%; height: auto; margin: 0 auto; font-family: inherit; }
.wide { max-width: 720px; }
.tall { display: none; max-width: 420px; }
@media (max-width: 600px) {
  .wide { display: none; }
  .tall { display: block; }
}
.k { font-size: 13px; fill: var(--text-2); }
.v { font-size: 13px; }
.pct { font: 800 32px var(--display); fill: var(--text); }
.tag { font-size: 12px; font-weight: 700; }
.flow.live { stroke-dasharray: 7 7; animation: run 1.1s linear infinite; }
.still .flow.live { animation: none; }
@keyframes run { to { stroke-dashoffset: -14; } }
@media (prefers-reduced-motion: reduce) { .flow.live { animation: none; } }
/* Below 360 px the phone drawing is scaled down past 0.85: its labels get 15 px, so they still show at 11 px or more. */
@media (max-width: 359px) { .tall .k, .tall .v { font-size: 15px; } }
</style>
